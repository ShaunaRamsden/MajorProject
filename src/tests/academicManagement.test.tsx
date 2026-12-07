import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import App from '../App'
import type { AcademicAdministration, AssessmentDetails } from '../services/academicAdministration'
import type { WorkspaceResult } from '../services/workspaceService'

const profile = { id: 'profile-a', name: 'Fictional Learner A' }
const second = { id: 'profile-b', name: 'Fictional Learner B' }
const publishedMark: AssessmentDetails = {
  id: 'assessment-a', apprenticeId: profile.id, apprenticeName: profile.name, academicYear: '2026/27', mark: 0,
  assessment: 'Alpha prototype', module: 'Software design', markedOn: '2026-10-01',
  revision: '1', active: true,
}
const pending: AssessmentDetails = {
  ...publishedMark, id: 'assessment-b', apprenticeId: second.id, apprenticeName: second.name,
  assessment: 'Beta report', module: 'Computer science', academicYear: '2025/26', mark: null, markedOn: null,
}
const identity = { fullName: 'Fictional Administrator', firstName: 'Fictional' }
const administrator = async () => ({ apprentices: [], average: null, assessments: 0, assignmentsUnavailable: false })

function open(path: string, workspace: WorkspaceResult) {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={[path]}>
    <App source={{ kind: 'dataverse', workspace: { getWorkspace: async () => workspace } }} />
  </MemoryRouter>)
  return user
}

it('shows authorised totals and supports assessment search, apprentice, module, year and status filters and sorting', async () => {
  const records = [pending, publishedMark]
  const user = open('/admin/academic', {
    kind: 'ready', identity, administrator,
    academic: { list: async () => ({ records, apprentices: [profile, second] }), get: vi.fn() },
  })
  const table = await screen.findByRole('table', { name: 'Assessment records' })
  const directory = screen.getByRole('region', { name: 'Assessment directory' })
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add assessment' }).disabled).toBe(true)
  expect(screen.getByRole('region', { name: 'Cohort academic overview' }).textContent).toContain('Cohort average0%')
  await user.click(within(table).getByRole('button', { name: 'Assessment' }))
  await user.click(within(table).getByRole('button', { name: 'Assessment' }))
  expect(within(table).getAllByRole('rowheader')[0]?.textContent).toContain('Beta report')
  expect(within(table).getByRole('columnheader', { name: 'Assessment' }).getAttribute('aria-sort')).toBe('descending')

  await user.type(within(directory).getByRole('searchbox'), 'Beta')
  await user.selectOptions(within(directory).getByLabelText('Apprentice', { exact: true }), second.id)
  await user.selectOptions(within(directory).getByLabelText('Module', { exact: true }), 'Computer science')
  await user.selectOptions(within(directory).getByLabelText('Academic year'), '2025/26')
  await user.selectOptions(within(directory).getByLabelText('Marking status'), 'Unmarked')
  expect(within(table).getAllByRole('rowheader')).toHaveLength(1)
  expect(within(table).getByRole('rowheader', { name: 'Beta report' })).toBeTruthy()
  await user.selectOptions(within(directory).getByLabelText('Marking status'), 'Marked')
  expect(within(directory).getByRole('status').textContent).toContain('No assessments match your search.')
  await user.click(within(directory).getByRole('button', { name: 'Clear filters' }))
  expect(within(screen.getByRole('table', { name: 'Assessment records' })).getAllByRole('rowheader')).toHaveLength(2)
})

it('validates and saves an edit and refreshes the detail and cohort average', async () => {
  let record = publishedMark
  const update = vi.fn<NonNullable<AcademicAdministration['update']>>(async (_, values) => {
    record = { ...record, mark: Number(values.mark), revision: '2' }
  })
  const user = open('/admin/academic/assessment-a/edit', {
    kind: 'ready', identity, administrator,
    academic: { list: async () => ({ records: [record, pending], apprentices: [profile, second] }), get: async () => record, update },
  })
  const mark = await screen.findByRole('textbox', { name: 'Mark (%)' })
  await user.clear(mark)
  await user.type(mark, '101')
  await user.click(screen.getByRole('button', { name: 'Save assessment' }))
  expect(screen.getByRole('alert').textContent).toContain('Enter a mark from 0 to 100')
  expect(document.activeElement).toBe(mark)
  expect(update).not.toHaveBeenCalled()

  await user.clear(mark)
  await user.type(mark, '77.5')
  await user.click(screen.getByRole('button', { name: 'Save assessment' }))
  expect(await screen.findByText('Assessment saved.')).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Assessment details' }).textContent).toContain('77.5%')
  await user.click(screen.getByRole('link', { name: 'Back to academic records' }))
  expect((await screen.findByRole('region', { name: 'Cohort academic overview' })).textContent).toContain('Cohort average78%')
})

it('keeps access failures separate from recoverable directory errors', async () => {
  const list = vi.fn<AcademicAdministration['list']>()
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce({ records: [], apprentices: [] })
  const user = open('/admin/academic', { kind: 'ready', identity, administrator, academic: { list, get: vi.fn() } })
  expect((await screen.findByRole('alert')).textContent).toContain('Academic records unavailable')
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No assessment records are available.')).toBeTruthy()
})

it('prevents someone without an administrator workspace from opening the academic edit route', async () => {
  const get = vi.fn()
  open('/admin/academic/assessment-a/edit', {
    kind: 'ready', identity: { fullName: 'Fictional Manager', firstName: 'Fictional' }, manager: administrator,
    academic: { list: vi.fn(), get, update: vi.fn() },
  })
  expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy()
  expect(get).not.toHaveBeenCalled()
})

it('shows cohort marks and counts across assessments rather than averaging apprentice means', async () => {
  const records = [
    publishedMark, pending,
    { ...pending, id: 'assessment-c', assessment: 'Gamma test', mark: 80, markedOn: '2026-10-02' },
    { ...pending, id: 'assessment-d', assessment: 'Delta review', mark: 80, markedOn: '2026-10-03' },
  ]
  open('/admin/academic', {
    kind: 'ready', identity, administrator,
    academic: { list: async () => ({ records, apprentices: [profile, second] }), get: vi.fn() },
  })
  const totals = await screen.findByRole('region', { name: 'Cohort academic overview' })
  expect(totals.textContent).toContain('Cohort average53%')
  expect(within(totals).getByText('Based on 3 marked assessments')).toBeTruthy()
  expect(totals.textContent).toContain('Unmarked1')
  const chart = within(screen.getByRole('region', { name: 'Latest cohort marks' }))
  expect(chart.getByText(/Alpha prototype, Software design, .*: 0%/)).toBeTruthy()
  expect(chart.queryByText(/Beta report/)).toBeNull()
})

it('creates an unmarked assessment through a supplied secure service using the same request on retry', async () => {
  const created = { ...publishedMark, mark: null, markedOn: null, submissionDueOn: '2026-12-05', submittedOn: '2026-12-07' }
  const create = vi.fn<NonNullable<AcademicAdministration['provisioning']>['create']>()
    .mockResolvedValueOnce({ kind: 'unverified' })
    .mockImplementation(async (command) => ({
      kind: 'verified', requestId: command.requestId, apprenticeId: command.apprenticeId, assessmentId: created.id,
    }))
  const user = open('/admin/academic', {
    kind: 'ready', identity, administrator,
    academic: {
      list: async () => ({ records: [], apprentices: [profile] }), get: async () => created,
      provisioning: { create, candidates: async () => [{ ...profile, revision: 'confirmed-generation' }], update: vi.fn() },
    },
  })
  await user.click(await screen.findByRole('link', { name: 'Add assessment' }))
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Apprentice' }), profile.id)
  await user.type(screen.getByLabelText(/Assessment title/), 'Fictional entry')
  await user.type(screen.getByLabelText(/Module name/), 'Fictional module')
  await user.click(screen.getByRole('button', { name: 'Save assessment' }))
  expect(await screen.findByText(/result could not be verified/i)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Retry same request' }))
  expect(await screen.findByText('Assessment saved.')).toBeTruthy()
  expect(create.mock.calls[0]?.[0]).toEqual(create.mock.calls[1]?.[0])
  expect(create.mock.calls[0]?.[0]).toMatchObject({
    apprenticeId: profile.id, expectedRevision: 'confirmed-generation', values: { mark: '', markedOn: '' },
  })
  expect(screen.getByText('Submitted late')).toBeTruthy()
})

it('blocks direct access to the Add route when no secure service is configured', async () => {
  open('/admin/academic/new', {
    kind: 'ready', identity, administrator,
    academic: { list: vi.fn(), get: vi.fn(), update: vi.fn() },
  })
  expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy()
})
