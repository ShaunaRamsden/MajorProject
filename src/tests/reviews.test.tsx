import { currentReviewSummary } from '../utils/reviewSummary'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { ReviewsWorkspace } from '../components/ReviewsWorkspace'
import { makeDemoProgress } from '../mock/progress'
import { createProvisioningTestDouble } from '../mock/secureProvisioning'
import { ReviewsPage } from '../pages/ReviewsPage'
import type { ManagerDirectorySnapshot } from '../services/managerAdministration'
import type { ReviewAdministration, ReviewCommand, ReviewDetails } from '../services/reviewAdministration'
import { shiftDays, ukToday } from '../utils/dates'
import { reviewMetrics, reviewState, validateReviewCompletion, validReviewDate } from '../utils/reviews'
import { summariseProgress } from '../utils/progress'

const date = '2028-02-29'
const past = '2028-02-28'
const future = '2028-03-01'
const base: ReviewDetails = { id: 'review-1', apprenticeId: 'a1', title: 'Fictional planning review', reviewer: 'Fictional Manager', scheduledOn: date, status: 'scheduled' }
const completed: ReviewDetails = { ...base, id: 'history', title: 'Previous fictional review', scheduledOn: past, status: 'complete', outcome: 'follow-up' }

it('uses explicit completion, includes dates on inclusive boundaries and handles historical missing information', () => {
  const records: ReviewDetails[] = [base, completed, { ...base, scheduledOn: past }, { ...base, scheduledOn: future }, { ...base, scheduledOn: null }]
  expect(records.map(row => reviewState(row, date))).toEqual(['Due today', 'Completed', 'Overdue', 'Upcoming', 'No scheduled date'])
  expect(reviewMetrics(records, date)).toEqual({ total: 5, completed: 1, dueToday: 1, upcoming: 1, overdue: 1, missing: 1, followUp: 1, rate: 20 })
  expect(reviewMetrics([], date)).toMatchObject({ total: 0, followUp: 0, rate: null })
  expect(reviewState({ ...base, completedOn: past } as ReviewDetails, date)).toBe('Due today')
  expect(validReviewDate(date)).toBe(true)
  expect(validReviewDate('2027-02-29')).toBe(false)
  expect(validateReviewCompletion({ completedOn: future, nextReviewOn: future, outcome: '' }, date))
    .toMatchObject({ completedOn: expect.any(String), nextReviewOn: expect.any(String) })
  expect(validateReviewCompletion({ completedOn: past, nextReviewOn: date, outcome: 'follow-up' }, date)).toEqual({})
})

it('combines authorised current progress and exposes missing submission dates', () => {
  const demo = makeDemoProgress(date)
  const progress = { ...demo, academicRecords: demo.academicRecords.map((row, index) => index ? row : { ...row, submissionDueOn: past }) }
  expect(currentReviewSummary(progress, date)).toMatchObject({
    academic: { marked: 6, average: 72 },
    submissions: { records: 6, dated: 1, overdue: 1 },
    milestones: { total: 5, completed: 1 },
    certifications: { achieved: 2, total: 4 },
    skills: { assigned: 6, evidenced: 4, rate: 67 },
    reviews: { completed: 1, upcoming: 1 },
  })
  expect(currentReviewSummary(demo, date).submissions.dated).toBe(0)
})

const profiles = [
  { id: 'a1', name: 'Fictional Learner', managers: [{ id: 'manager', name: 'Fictional Manager' }] },
  { id: 'a2', name: 'Example Learner', managers: [{ id: 'another', name: 'Second Manager' }] },
]

it('filters and sorts reviews, navigates the calendar and shows date-safe history and current progress', async () => {
  const user = userEvent.setup()
  render(<ReviewsWorkspace records={[base, completed, { ...base, id: 'other', apprenticeId: 'a2', title: 'Other review', scheduledOn: future }]}
    today={date} apprentices={profiles} administrator readProgress={async () => makeDemoProgress(date)} />)
  const region = screen.getByRole('region', { name: 'Review schedule' })
  const table = within(region).getByRole('table')
  await user.click(within(table).getByRole('button', { name: 'Review' }))
  expect(within(table).getByRole('columnheader', { name: 'Review' }).getAttribute('aria-sort')).toBe('ascending')
  await user.selectOptions(within(region).getByLabelText('Manager'), 'manager')
  await user.selectOptions(within(region).getByLabelText('Apprentice'), 'a1')
  await user.selectOptions(within(region).getByLabelText('Review status'), 'Completed')
  await user.type(within(region).getByLabelText('Search reviews'), 'previous')
  await user.type(within(region).getByLabelText('Scheduled from'), past)
  expect(within(table).getAllByRole('row')).toHaveLength(2)
  await user.click(within(table).getByRole('button', { name: completed.title }))
  const detail = screen.getByRole('region', { name: completed.title })
  expect(detail.textContent).toContain('Completed onNot recorded')
  expect(detail.textContent).toContain('Follow-up required')
  expect(await screen.findByText('No submission deadlines recorded')).toBeTruthy()
  await user.click(within(detail).getByRole('button', { name: 'Close review details' }))
  await user.click(within(region).getByRole('button', { name: 'Clear filters' }))
  await user.click(within(region).getByRole('button', { name: 'Calendar view' }))
  within(region).getByRole('button', { name: '29 Feb 2028, 1 review' }).focus()
  await user.keyboard('{ArrowRight}')
  expect(document.activeElement?.getAttribute('aria-label')).toBe('1 Mar 2028, 1 review')
})

const directory: ManagerDirectorySnapshot = {
  managers: [{ id: 'manager', name: 'Fictional manager', eligible: true }, { id: 'next', name: 'Next manager', eligible: true }],
  apprentices: [{ id: 'a1', name: 'Fictional Learner', reference: 'DEMO-01', programme: 'Example', active: true,
    state: 'assigned', managerIds: ['manager'], revision: 'revision' }],
}
const schedule = { kind: 'schedule', requestId: 'schedule-1', apprenticeId: 'a1', expectedAssignment: 'revision',
  values: { title: 'Fictional review', reviewer: '', scheduledOn: date } } as const

it('enforces assignment scope and field restrictions, rolls back, replays and rejects the previous manager after reassignment', async () => {
  const store = createProvisioningTestDouble(directory, { a1: 'owner' })
  const manager = store.services('manager', false).reviews
  const other = store.services('next', false).reviews
  const admin = store.services('admin', true)
  expect(await other.save(schedule)).toEqual({ kind: 'denied' })
  expect(await store.services('owner', false).reviews.save(schedule)).toEqual({ kind: 'denied' })
  expect(await manager.save({ ...schedule, values: { ...schedule.values, reviewer: 'Spoofed reviewer' } })).toEqual({ kind: 'denied' })
  expect(await manager.save({ ...schedule, expectedAssignment: 'stale' })).toEqual({ kind: 'conflict' })
  for (const failure of ['owner', 'share'] as const) {
    store.failNextVerification(failure)
    expect(await manager.save(schedule)).toEqual({ kind: 'rolled-back' })
    expect(store.snapshot()).toMatchObject({ reviews: [], receipts: {} })
  }

  const receipt = await manager.save(schedule)
  expect(receipt.kind).toBe('verified')
  expect(await manager.save(schedule)).toEqual(receipt)
  expect(await manager.save({ ...schedule, values: { ...schedule.values, title: 'Different request' } })).toEqual({ kind: 'conflict' })
  const original = store.snapshot().reviews[0]!
  expect(original).toMatchObject({ access: { ownerId: 'owner', managedManagerId: 'manager' }, detail: { reviewer: 'Fictional manager' } })
  store.addIndependentReader(original.detail.id, 'independent')
  const update = { id: original.detail.id, expectedAssignment: 'revision', rowVersion: original.detail.revision!, requestId: 'update-1' }
  expect(await manager.save({ ...update, kind: 'edit', values: { ...schedule.values, reviewer: 'Changed' } })).toEqual({ kind: 'denied' })
  const reschedule: ReviewCommand = { ...update, kind: 'reschedule', scheduledOn: future }
  store.failNextVerification('share')
  expect(await manager.save(reschedule)).toEqual({ kind: 'rolled-back' })
  expect(store.snapshot().reviews[0]?.detail).toEqual(original.detail)
  expect(store.snapshot().receipts[reschedule.requestId]).toBeUndefined()
  const changed = await manager.save(reschedule)
  expect(changed.kind).toBe('verified')
  expect(await manager.save(reschedule)).toEqual(changed)
  expect(await manager.save({ ...reschedule, requestId: 'stale-row' })).toEqual({ kind: 'conflict' })
  expect(store.snapshot().reviews[0]?.detail).toMatchObject({ title: schedule.values.title, reviewer: 'Fictional manager', scheduledOn: future })
  const newRow = store.snapshot().reviews[0]!
  const complete: ReviewCommand = { ...update, requestId: 'complete', rowVersion: newRow.detail.revision!, kind: 'complete',
    values: { completedOn: '2025-12-12', outcome: 'follow-up', nextReviewOn: future } }
  const reassign = admin.managers.change?.({ requestId: 'reassign', operation: 'reassign', apprenticeId: 'a1', managerId: 'next',
    previousManagerId: 'manager', expectedRevision: 'revision' })
  const [assignmentChange, previousWrite] = await Promise.all([reassign, manager.save(complete)])
  expect(assignmentChange).toMatchObject({ kind: 'verified' })
  expect(previousWrite).toEqual({ kind: 'denied' })
  expect(await manager.save(schedule)).toEqual({ kind: 'denied' })
  const assigned = (await other.candidates())[0]!
  expect(await other.save({ ...complete, expectedAssignment: assigned.revision })).toMatchObject({ kind: 'verified' })
  expect(store.snapshot().reviews[0]).toMatchObject({
    detail: { status: 'complete', outcome: 'follow-up' },
    access: { ownerId: 'owner', managedManagerId: 'next', unrelatedReaders: ['independent'] },
  })
  const history = store.snapshot().reviews[0]!.detail
  expect(await admin.reviews.save({
    ...reschedule, requestId: 'change-complete', expectedAssignment: assigned.revision, rowVersion: history.revision!,
  })).toEqual({ kind: 'conflict' })
  expect(store.snapshot().reviews[0]?.detail).toEqual(history)
  expect(summariseProgress({ ...makeDemoProgress(date), reviews: [history] }, date).upcomingReviews).toEqual([])
})

it('gates live controls and supports the local manager schedule, reschedule and completion forms', async () => {
  const user = userEvent.setup()
  const store = createProvisioningTestDouble(directory, { a1: 'owner' })
  const list: ReviewAdministration['list'] = async () => ({ apprentices: profiles.slice(0, 1), records: store.snapshot().reviews.map(row => row.detail) })
  const readProgress = async () => makeDemoProgress(date)
  const { rerender } = render(<MemoryRouter><ReviewsPage service={{ list, readProgress }} manager /></MemoryRouter>)
  expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Schedule review' })).disabled).toBe(true)
  const provisioning = store.services('manager', false).reviews
  let lostResponse = true
  rerender(<MemoryRouter><ReviewsPage service={{ list, readProgress, provisioning: {
    ...provisioning,
    async save(command) {
      const result = await provisioning.save(command)
      if (lostResponse) { lostResponse = false; throw new Error('Fictional response loss') }
      return result
    },
  } }} manager /></MemoryRouter>)
  await user.click(await screen.findByRole('button', { name: 'Schedule review' }))
  const editor = screen.getByRole('region', { name: 'Schedule review' })
  await user.selectOptions(await within(editor).findByLabelText('Apprentice'), 'a1')
  expect(within(editor).queryByLabelText('Reviewer display name')).toBeNull()
  await user.type(within(editor).getByLabelText('Review title'), 'Example review')
  await user.type(within(editor).getByLabelText('Scheduled date'), date)
  await user.click(within(editor).getByRole('button', { name: 'Save review' }))
  await user.click(await within(editor).findByRole('button', { name: 'Retry same request' }))
  expect(store.snapshot().reviews).toHaveLength(1)
  const open = async () => user.click(await within(await screen.findByRole('table', { name: 'Progress reviews' })).findByRole('button', { name: 'Example review' }))
  await open()
  await user.click(screen.getByRole('button', { name: 'Reschedule review' }))
  const reschedule = screen.getByRole('region', { name: 'Reschedule review' })
  expect(within(reschedule).queryByLabelText('Review title')).toBeNull()
  const scheduled = await within(reschedule).findByLabelText('Scheduled date')
  await user.clear(scheduled)
  await user.type(scheduled, future)
  await user.click(within(reschedule).getByRole('button', { name: 'Save review' }))
  await open()
  await user.click(screen.getByRole('button', { name: 'Complete review' }))
  const complete = screen.getByRole('region', { name: 'Complete review' })
  await user.selectOptions(await within(complete).findByLabelText('Review outcome'), 'follow-up')
  await user.type(within(complete).getByLabelText('Proposed next review date'), shiftDays(ukToday(), 5))
  await user.click(within(complete).getByRole('button', { name: 'Save review' }))
  expect((await screen.findByRole('region', { name: 'Review summary' })).textContent).toContain('Completion rate100%')
  expect(store.snapshot().reviews[0]?.detail).toMatchObject({ outcome: 'follow-up', status: 'complete', scheduledOn: future })
})
