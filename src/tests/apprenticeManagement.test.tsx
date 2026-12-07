import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { makeDemoProgress } from '../mock/progress'
import type { ApprenticeProfile } from '../models/apprenticeAdministration'
import { ApprenticeAdministrationError, type ApprenticeAdministration } from '../services/apprenticeAdministration'

const profile: ApprenticeProfile = {
  id: '00000000-0000-4000-8000-000000000001', fullName: 'Fictional Ada', preferredName: 'Ada',
  reference: 'APSI-TEST-101', programme: 'Software Engineering', pathway: 'Cloud', level: 6,
  startDate: '2026-01-01', expectedCompletionDate: '2028-01-01', status: 'Active', active: true, version: '2',
}
const other: ApprenticeProfile = {
  ...profile, id: '00000000-0000-4000-8000-000000000002', fullName: 'Fictional Zane', preferredName: 'Zane',
  reference: 'APSI-TEST-102', programme: 'Data Engineering', pathway: 'Analytics', status: 'Completed',
}
const account = { id: other.id, name: 'Example Account', email: 'example@example.test' }
const progress = makeDemoProgress('2026-12-06')
const directory = '/admin/apprentices'

function mockService(overrides: Partial<ApprenticeAdministration> = {}): ApprenticeAdministration {
  return {
    canOnboard: true,
    list: vi.fn().mockResolvedValue([profile, other]),
    getProfile: vi.fn().mockResolvedValue(profile),
    getDetail: vi.fn().mockResolvedValue({ profile, account, managers: ['Fictional Manager'], progress }),
    findAccount: vi.fn().mockResolvedValue(account),
    create: vi.fn().mockResolvedValue(profile.id),
    update: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

function open(path: string, service: ApprenticeAdministration, isAdministrator = true) {
  render(<MemoryRouter initialEntries={[path]}><App source={{
    kind: 'dataverse', workspace: {
      async getWorkspace() {
        return {
          kind: 'ready', identity: { fullName: 'Fictional Administrator', firstName: 'Fictional' },
          administrator: isAdministrator
            ? async () => ({ apprentices: [], assessments: 0, average: null, assignmentsUnavailable: false })
            : undefined,
          apprentices: isAdministrator ? service : undefined,
        }
      },
    },
  }} /></MemoryRouter>)
  return userEvent.setup()
}

describe('administrator apprentice workspace', () => {
  it('shows the dedicated navigation and combines search, programme, pathway and status filters', async () => {
    const user = open(directory, mockService())
    const table = await screen.findByRole('table', { name: 'Apprentice directory' })
    const navigation = screen.getByRole('group', { name: 'Administration' })
    expect(within(navigation).getAllByRole('link')).toHaveLength(9)
    expect(within(navigation).getByRole('link', { name: 'Overview' })).toBeTruthy()
    expect(within(navigation).getByRole('link', { name: 'Apprentices', current: 'page' })).toBeTruthy()

    await user.click(within(table).getByRole('button', { name: 'Name' }))
    expect(within(table).getByRole('columnheader', { name: 'Name' }).getAttribute('aria-sort')).toBe('descending')
    expect(within(table).getAllByRole('rowheader')[0]?.textContent).toBe(other.fullName)

    await user.selectOptions(screen.getByLabelText('Programme'), profile.programme)
    await user.selectOptions(screen.getByLabelText('Pathway'), profile.pathway)
    await user.selectOptions(screen.getByLabelText('Apprenticeship status'), profile.status)
    await user.type(screen.getByRole('searchbox', { name: 'Search apprentices' }), profile.reference)
    expect(within(table).getAllByRole('rowheader').map((row) => row.textContent)).toEqual([profile.fullName])
    await user.selectOptions(screen.getByLabelText('Apprenticeship status'), other.status)
    expect(screen.getByText('No apprentices match your filters.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(within(await screen.findByRole('table')).getAllByRole('rowheader')).toHaveLength(2)
  })

  it('renders the linked account, manager, milestone and review detail', async () => {
    open(`${directory}/${profile.id}`, mockService())
    expect(await screen.findByRole('heading', { name: profile.fullName })).toBeTruthy()
    expect(screen.getByText(`Example Account (${account.email})`)).toBeTruthy()
    expect(screen.getByText('Fictional Manager')).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Progress reviews' })).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Open milestones' })).toBeTruthy()
    expect(screen.getByText('Deactivation requires an approved retention policy.')).toBeTruthy()
  })

  it('validates and creates a profile using an explicitly selected matched account', async () => {
    const service = mockService()
    const user = open(`${directory}/new`, service)
    const save = await screen.findByRole('button', { name: 'Save apprentice' })
    await user.click(save)
    expect(screen.getByRole('alert').textContent).toContain('Review the fields')
    expect(screen.getByLabelText('Full name').getAttribute('aria-invalid')).toBe('true')
    expect(service.create).not.toHaveBeenCalled()

    await user.type(screen.getByRole('textbox', { name: 'Work email' }), account.email)
    await user.click(screen.getByRole('button', { name: 'Find account' }))
    await user.click(await screen.findByRole('button', { name: /Select Example Account/ }))
    await user.type(screen.getByLabelText('Full name', { exact: false }), profile.fullName)
    await user.type(screen.getByLabelText('Preferred name', { exact: false }), profile.preferredName)
    await user.type(screen.getByLabelText('Apprentice reference', { exact: false }), profile.reference)
    await user.type(screen.getByLabelText('Programme', { exact: false }), profile.programme)
    await user.type(screen.getByLabelText('Apprenticeship level', { exact: false }), '6')
    fireEvent.change(screen.getByLabelText('Start date', { exact: false }), { target: { value: profile.startDate } })
    fireEvent.change(screen.getByLabelText('Expected completion date', { exact: false }), { target: { value: profile.expectedCompletionDate } })
    await user.click(save)
    expect(await screen.findByText('Apprentice profile created.')).toBeTruthy()
    expect(service.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ reference: profile.reference }), account)
  })

  it('edits a profile and reports the save in its detail view', async () => {
    const service = mockService()
    const user = open(`${directory}/${profile.id}/edit`, service)
    const preferredName = await screen.findByLabelText('Preferred name')
    expect((screen.getByLabelText('Apprentice reference') as HTMLInputElement).readOnly).toBe(true)
    await user.clear(preferredName)
    await user.type(preferredName, 'New name')
    await user.click(screen.getByRole('button', { name: 'Save apprentice' }))
    expect(await screen.findByText('Apprentice profile updated.')).toBeTruthy()
    expect(service.update).toHaveBeenCalledExactlyOnceWith(profile, expect.objectContaining({ preferredName: 'New name' }))
  })

  it('blocks direct administration routes for non-administrators', async () => {
    const service = mockService()
    open(`${directory}/${profile.id}/edit`, service, false)
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Administration' })).toBeNull()
    expect(service.getProfile).not.toHaveBeenCalled()
  })

  it('retries a directory error and shows an empty result', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('Private error details')).mockResolvedValueOnce([])
    const user = open(directory, mockService({ list }))
    expect(await screen.findByRole('heading', { name: 'Apprentices unavailable' })).toBeTruthy()
    expect(screen.queryByText('Private error details')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('There are no apprentice profiles available.')).toBeTruthy()
  })

  it('shows duplicate account errors and continues to show the form', async () => {
    const message = 'This organisational account already has an apprentice profile.'
    const user = open(`${directory}/new`, mockService({
      findAccount: vi.fn().mockRejectedValue(new ApprenticeAdministrationError('duplicate', message)),
    }))
    await user.type(await screen.findByRole('textbox', { name: 'Work email' }), account.email)
    await user.click(screen.getByRole('button', { name: 'Find account' }))
    expect((await screen.findByRole('alert')).textContent).toBe(message)
    expect(screen.getByRole('button', { name: 'Save apprentice' })).toBeTruthy()
  })
})
