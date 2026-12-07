import { expect, it } from 'vitest'
import { submissionStatus } from '../utils/assessmentSubmission'

it.each([
  [null, null, 'No submission dates recorded'],
  [null, '2026-12-04', 'Submitted'],
  ['2026-12-06', null, 'Overdue'],
  ['2026-12-07', null, 'Awaiting submission'],
  ['2026-12-08', null, 'Awaiting submission'],
  ['2026-12-05', '2026-12-04', 'Submitted'],
  ['2026-12-05', '2026-12-05', 'Submitted'],
  ['2026-12-05', '2026-12-06', 'Submitted late'],
])('derives submission status from due %s and actual %s', (submissionDueOn, submittedOn, expected) => {
  expect(submissionStatus({ submissionDueOn, submittedOn }, '2026-12-07')).toBe(expected)
})
