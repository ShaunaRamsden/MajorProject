import type { ApprenticeProgress } from '../models/progress'
import { validReviewDate } from '../utils/reviews'

export const submissionTypes = {
  academic: 'Assessment submission',
  milestone: 'Milestone progress',
  certification: 'Certification achievement',
  skill: 'Skills evidence',
  reflection: 'Review reflection',
} as const

export type SubmissionType = keyof typeof submissionTypes
export type SubmissionStatus = 'Draft' | 'Submitted' | 'Under review' | 'Approved' | 'Returned for amendment' | 'Rejected'
export type ReviewDecision = 'Under review' | 'Approved' | 'Returned for amendment' | 'Rejected'

export const contributionFields = {
  academic: { reportedOn: 'Actual submission date' },
  milestone: { description: 'Progress update', reportedOn: 'Requested completion date (optional)' },
  certification: { reportedOn: 'Achievement date', description: 'Verification details' },
  skill: { description: 'Evidence description' },
  reflection: { description: 'Personal reflection', discussion: 'Discussion points', achievements: 'Development achievements',
    support: 'Challenges and support', goals: 'Proposed goals' },
} satisfies Record<SubmissionType, Record<string, string>>

type Contribution = { reportedOn?: string; description?: string; discussion?: string; achievements?: string; support?: string; goals?: string }

export type SelfServiceCommand = { requestId: string } & (
  | { operation: 'profile'; preferredName: string; revision: string }
  | { operation: 'contribute'; type: SubmissionType; targetId: string; values: Contribution; submit: boolean;
      amendment?: { id: string; revision: string } }
  | { operation: 'review'; id: string; revision: string; assignmentRevision: string | null; decision: ReviewDecision; feedback: string }
)

export interface Submission {
  id: string
  type: SubmissionType
  targetId: string
  targetName: string
  apprenticeId: string
  apprenticeName: string
  values: Contribution
  status: SubmissionStatus
  revision: string
  assignmentRevision: string | null
  submittedAt: string | null
  attempts: { values: Contribution; submittedAt: string }[]
  feedback: string
  decisions: { decision: ReviewDecision; feedback: string; reviewedAt: string }[]
}

export type SelfServiceResult =
  | { kind: 'verified'; id: string; requestId: string }
  | { kind: 'denied' | 'conflict' | 'rolled-back' | 'invalid' }

export interface SelfService {
  own(): Promise<{ preferredName: string; revision: string; submissions: Submission[] } | undefined>
  queue(): Promise<Submission[]>
  send(command: SelfServiceCommand): Promise<SelfServiceResult>
}

export function contributionTargets(progress: ApprenticeProgress, type: SubmissionType) {
  const target = <Row extends { id: string; apprenticeId: string }>(rows: readonly Row[], label: (row: Row) => string | undefined) =>
    rows.flatMap(row => {
      const name = row.apprenticeId === progress.apprentice.id ? label(row) : undefined
      return name ? [{ id: row.id, name }] : []
    })
  switch (type) {
    case 'academic': return target(progress.academicRecords, row => row.assessment)
    case 'milestone': return target(progress.milestones, row => row.completedOn ? undefined : row.title)
    case 'certification': return target(progress.certifications, row => row.status === 'achieved' ? undefined : row.name)
    case 'skill': return target(progress.apprenticeSkills, row => progress.skills.find(skill => skill.id === row.skillId)?.name)
    case 'reflection': return target(progress.reviews, row => row.title)
  }
}

export function validContribution(type: SubmissionType, values: Contribution, today: string, submit = true) {
  const fields = contributionFields[type]
  if (Object.entries(values).some(([key, value]) => !Object.hasOwn(fields, key) ||
      typeof value !== 'string' || value.trim().length > 2000)) return false
  const date = values.reportedOn
  if (date && (!validReviewDate(date) || date > today)) return false
  if (!submit) return true
  if ((type === 'academic' || type === 'certification') && !date) return false
  return type === 'academic' || Boolean(values.description?.trim())
}

export const openSubmission = (state: SubmissionStatus) => state !== 'Approved' && state !== 'Rejected'
