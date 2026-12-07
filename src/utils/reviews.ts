import type { ProgressReview } from '../models/progress'
import type { ReviewCompletion, ReviewSchedule } from '../services/reviewAdministration'
import { dateOnly } from '../services/dataverseReads'

export const reviewOutcomes = { 'follow-up': 'Follow-up required', 'no-follow-up': 'No follow-up required' } as const

export const reviewStates = ['Upcoming', 'Due today', 'Overdue', 'Completed', 'No scheduled date'] as const

export function reviewState(row: Pick<ProgressReview, 'status' | 'scheduledOn'>, today: string): typeof reviewStates[number] {
  if (row.status === 'complete') return 'Completed'
  if (!row.scheduledOn) return 'No scheduled date'
  if (row.scheduledOn < today) return 'Overdue'
  return row.scheduledOn === today ? 'Due today' : 'Upcoming'
}

export function reviewMetrics(records: readonly ProgressReview[], today: string) {
  const states = records.map(row => reviewState(row, today))
  const completed = states.filter(state => state === 'Completed').length
  return {
    total: records.length, completed, dueToday: states.filter(state => state === 'Due today').length,
    upcoming: states.filter(state => state === 'Upcoming').length, overdue: states.filter(state => state === 'Overdue').length,
    missing: states.filter(state => state === 'No scheduled date').length,
    followUp: records.filter(row => row.status === 'complete' && row.outcome === 'follow-up').length,
    rate: records.length ? Math.round(completed * 100 / records.length) : null,
  }
}

export function validReviewDate(value: string) {
  try { return dateOnly(value) === value && value >= '1753-01-01' }
  catch { return false }
}

export function validateReviewSchedule(values: ReviewSchedule, manager: boolean) {
  const errors: Partial<Record<keyof ReviewSchedule, string>> = {}
  if (!values.title.trim() || values.title.trim().length > 200) errors.title = 'Enter a title of up to 200 characters.'
  if (!manager && (!values.reviewer.trim() || values.reviewer.trim().length > 150)) errors.reviewer = 'Enter a reviewer name of up to 150 characters.'
  if (!validReviewDate(values.scheduledOn)) errors.scheduledOn = 'Enter a valid scheduled date.'
  return errors
}

export function validateReviewCompletion(values: ReviewCompletion, today: string) {
  const errors: Partial<Record<keyof ReviewCompletion, string>> = {}
  if (!validReviewDate(values.completedOn) || values.completedOn > today) errors.completedOn = 'Enter a completion date on or before today.'
  if (values.outcome && !Object.hasOwn(reviewOutcomes, values.outcome)) errors.outcome = 'Select a valid review outcome.'
  if (values.nextReviewOn && (!validReviewDate(values.nextReviewOn) || values.nextReviewOn <= values.completedOn))
    errors.nextReviewOn = 'Enter a next review date after completion.'
  return errors
}
