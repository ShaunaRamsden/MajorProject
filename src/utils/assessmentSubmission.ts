import type { AcademicRecord } from '../models/progress'

export function submissionStatus(record: Pick<AcademicRecord, 'submissionDueOn' | 'submittedOn'>, today: string) {
  const { submissionDueOn, submittedOn } = record
  if (submittedOn) return submissionDueOn && submittedOn > submissionDueOn ? 'Submitted late' : 'Submitted'
  if (!submissionDueOn) return 'No submission dates recorded'
  return submissionDueOn < today ? 'Overdue' : 'Awaiting submission'
}
