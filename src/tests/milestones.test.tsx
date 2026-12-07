import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { MilestoneWorkspace } from '../components/MilestoneWorkspace'
import { createProvisioningTestDouble } from '../mock/secureProvisioning'
import { MilestonesPage } from '../pages/admin/MilestonesPage'
import type { Milestone } from '../models/progress'
import type { ManagerDirectorySnapshot } from '../services/managerAdministration'
import type { MilestoneForm } from '../services/milestoneAdministration'
import { dateOnly } from '../services/dataverseReads'
import { calendarDays, milestoneStatus, milestoneSummary, monthStart } from '../utils/milestones'
import { validateMilestone } from '../utils/milestoneForm'

const today = '2026-12-31'
const row: Milestone = { id: 'm0', apprenticeId: 'a1', title: 'Fictional review', category: 'Academic', dueOn: today, completedOn: null }
const form: MilestoneForm = { title: 'Fictional submission', category: 'Portfolio', dueOn: '2025-12-04', completedOn: '', description: '' }

it('distinguishes today, past, future, missing and completed overdue dates and uses a Monday to Sunday week', () => {
  const sample = [
    row,
    { ...row, dueOn: '2026-12-28' },
    { ...row, dueOn: '2027-01-03' },
    { ...row, dueOn: '2027-01-04' },
    { ...row, dueOn: '2026-12-10', completedOn: '2026-12-12' },
    { ...row, dueOn: null },
  ]
  expect(sample.map(item => milestoneStatus(item, today))).toEqual(['Due today', 'Overdue', 'Upcoming', 'Upcoming', 'Complete', 'No due date'])
  expect(milestoneSummary(sample, today)).toMatchObject({
    total: 6, completed: 1, completionRate: 17, overdue: 1, dueToday: 1, dueThisWeek: 3, upcoming: 2, dueSoon: 3,
  })
  expect(milestoneSummary([], today).completionRate).toBeNull()
})

it('preserves Date Only values and generates complete weeks across leap years and year changes', () => {
  expect(dateOnly('2024-02-29T00:00:00.000Z')).toBe('2024-02-29')
  expect(monthStart('2026-12-31', 1)).toBe('2027-01-01')
  expect(monthStart('2027-01-01', -1)).toBe('2026-12-01')
  const days = calendarDays('2024-02-01')
  expect(days[0]).toBe('2024-01-29')
  expect(days).toContain('2024-02-29')
  expect(days.at(-1)).toBe('2024-03-03')
  expect(days.length % 7).toBe(0)
  expect(calendarDays('2025-02-01')).not.toContain('2025-02-29')
})

it('validates titles and dates, rejects future completions, and accepts valid late completions', () => {
  expect(validateMilestone({ ...form, title: '', dueOn: '2025-02-29', completedOn: '2027-01-01' }, today).errors)
    .toMatchObject({ title: expect.any(String), dueOn: expect.any(String), completedOn: expect.any(String) })
  expect(validateMilestone({ ...form, completedOn: '2025-12-07' }, today).errors).toEqual({})
})

it('filters and sorts milestones and supports keyboard month changes and selected date details', async () => {
  const user = userEvent.setup()
  render(<MilestoneWorkspace today={today} apprentices={[{ id: 'a1', name: 'Example learner' }, { id: 'a2', name: 'Second learner' }]}
    records={[row, { ...row, id: 'm1', apprenticeId: 'a2', category: 'Portfolio', title: 'Second task', dueOn: '2027-01-01' }]} />)
  const region = screen.getByRole('region', { name: 'Milestones' })
  const table = within(region).getByRole('table')
  await user.click(within(table).getByRole('button', { name: 'Milestone' }))
  expect(within(table).getByRole('columnheader', { name: 'Milestone' }).getAttribute('aria-sort')).toBe('ascending')
  const apprenticeSort = within(table).getByRole('button', { name: 'Apprentice' })
  await user.click(apprenticeSort)
  await user.click(apprenticeSort)
  expect(within(table).getAllByRole('rowheader')[0]?.textContent).toBe('Second task')
  await user.click(within(table).getByRole('button', { name: 'Completed on' }))
  expect(within(table).getByRole('columnheader', { name: 'Completed on' }).getAttribute('aria-sort')).toBe('ascending')
  await user.selectOptions(within(region).getByLabelText('Apprentice'), 'a2')
  await user.selectOptions(within(region).getByLabelText('Category'), 'Portfolio')
  await user.type(within(region).getByLabelText('Search milestones'), 'Second')
  expect(within(table).getAllByRole('row')).toHaveLength(2)
  await user.type(within(region).getByLabelText('Due from'), '2027-01-02')
  expect(within(region).getByText('No milestones match these filters.')).toBeTruthy()
  await user.click(within(region).getByRole('button', { name: 'Clear filters' }))
  await user.click(within(region).getByRole('button', { name: 'Calendar view' }))
  const date = within(region).getByRole('button', { name: '31 Dec 2026, 1 milestone' })
  date.focus()
  await user.keyboard('{ArrowRight}')
  expect(document.activeElement?.getAttribute('aria-label')).toBe('1 Jan 2027, 1 milestone')
  const detailsTrigger = within(region).getByRole('button', { name: 'Second task' })
  await user.click(detailsTrigger)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Second task' }))
  await user.click(screen.getByRole('button', { name: 'Close milestone details' }))
  expect(document.activeElement).toBe(detailsTrigger)
  await user.click(within(region).getByRole('button', { name: 'Next month' }))
  expect(within(region).getByText('February 2027')).toBeTruthy()
  await user.click(within(region).getByRole('button', { name: 'Today' }))
  expect(within(region).getByText('December 2026')).toBeTruthy()
  await user.click(within(region).getByRole('button', { name: '1 Jan 2027, 1 milestone' }))
  expect(within(region).getByText('January 2027')).toBeTruthy()
  expect(document.activeElement).toBe(within(region).getByRole('button', { name: '1 Jan 2027, 1 milestone', pressed: true }))
})

const directory: ManagerDirectorySnapshot = {
  managers: [{ id: 'manager', name: 'Fictional Manager', eligible: true }],
  apprentices: [{ id: 'a1', name: 'Example learner', reference: 'TEST-01', programme: 'Fictional programme',
    active: true, state: 'assigned', managerIds: ['manager'], revision: 'r1' }],
}
const creation = { kind: 'create', requestId: 'req1', apprenticeId: 'a1', expectedRevision: 'r1', values: form } as const

it('provisions correct ownership and access, rejects unauthorised and stale requests, rolls back and replays', async () => {
  const store = createProvisioningTestDouble(directory, { a1: 'owner' })
  const admin = store.services('admin', true).milestones
  const reader = store.services('reader', false).milestones
  expect(await reader.save(creation)).toEqual({ kind: 'denied' })
  expect(await admin.save({ ...creation, expectedRevision: 'stale' })).toEqual({ kind: 'conflict' })
  for (const failure of ['owner', 'share'] as const) {
    store.failNextVerification(failure)
    expect(await admin.save(creation)).toEqual({ kind: 'rolled-back' })
    expect(store.snapshot().milestones).toEqual([])
    expect(store.snapshot().receipts).toEqual({})
  }
  const receipt = await admin.save(creation)
  expect(receipt.kind).toBe('verified')
  expect(await admin.save(creation)).toEqual(receipt)
  expect(await admin.save({ ...creation, values: { ...form, title: 'Different' } })).toEqual({ kind: 'conflict' })
  expect(store.snapshot().milestones).toHaveLength(1)
  expect(store.snapshot().milestones[0]?.access).toEqual({ ownerId: 'owner', managedManagerId: 'manager', unrelatedReaders: [] })
})

it('offers no live writes without provisioning, then creates, edits and completes through the fictional service', async () => {
  const user = userEvent.setup()
  const store = createProvisioningTestDouble(directory, { a1: 'owner' })
  const provisioning = store.services('admin', true).milestones
  const list = async () => ({ records: store.snapshot().milestones.map(entry => entry.detail), apprentices: directory.apprentices })
  const { rerender } = render(<MilestonesPage service={{ list }} />)
  expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Add milestone' })).disabled).toBe(true)
  rerender(<MilestonesPage service={{ list, provisioning }} />)
  await user.click(await screen.findByRole('button', { name: 'Add milestone' }))
  const editor = screen.getByRole('region', { name: 'Add milestone' })
  await user.selectOptions(await within(editor).findByLabelText('Apprentice'), 'a1')
  await user.type(within(editor).getByLabelText('Title'), form.title)
  await user.type(within(editor).getByLabelText('Due date'), form.dueOn)
  await user.click(within(editor).getByRole('button', { name: 'Save milestone' }))
  const listRegion = await screen.findByRole('region', { name: 'Milestones' })
  await user.click(await within(listRegion).findByRole('button', { name: form.title }))
  await user.click(screen.getByRole('button', { name: 'Edit milestone' }))
  const edit = screen.getByRole('region', { name: 'Edit milestone' })
  await user.type(await within(edit).findByLabelText('Description'), 'Verified locally')
  await user.click(within(edit).getByRole('button', { name: 'Save milestone' }))
  await user.click(await screen.findByRole('button', { name: form.title }))
  await user.click(screen.getByRole('button', { name: 'Mark milestone complete' }))
  const complete = screen.getByRole('region', { name: 'Complete milestone' })
  await user.click(await within(complete).findByRole('button', { name: 'Save milestone' }))
  expect((await screen.findByRole('region', { name: 'Milestone summary' })).textContent).toContain('Completion rate100%')
  expect(store.snapshot().milestones[0]?.detail.description).toBe('Verified locally')
  expect(store.snapshot().milestones[0]?.detail.completedOn).toBeTruthy()
})
