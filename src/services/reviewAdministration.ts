import type { ApprenticeProgress, ProgressReview } from '../models/progress'

export type ReviewDetails = ProgressReview & { active?: boolean; revision?: string }
export type ReviewApprentice = { id: string; name: string; managers?: { id: string; name: string }[] }
export type ReviewSchedule = { title: string; reviewer: string; scheduledOn: string }
export type ReviewCompletion = { completedOn: string; outcome: NonNullable<ProgressReview['outcome']> | ''; nextReviewOn: string }

type ReviewRequest = { requestId: string; expectedAssignment: string }
type ReviewUpdate = ReviewRequest & { id: string; rowVersion: string }
export type ReviewCommand =
  | (ReviewRequest & { kind: 'schedule'; apprenticeId: string; values: ReviewSchedule })
  | (ReviewUpdate & { kind: 'edit'; values: ReviewSchedule })
  | (ReviewUpdate & { kind: 'reschedule'; scheduledOn: string })
  | (ReviewUpdate & { kind: 'complete'; values: ReviewCompletion })

export interface ReviewProvisioning {
  candidates(): Promise<{ id: string; name: string; revision: string }[]>
  save(command: ReviewCommand): Promise<
    { kind: 'verified'; id: string; requestId: string } |
    { kind: 'denied' | 'conflict' | 'rolled-back' | 'unverified' }
  >
}

export interface ReviewAdministration {
  list(apprenticeId?: string): Promise<{ records: ReviewDetails[]; apprentices: ReviewApprentice[] }>
  readProgress(id: string): Promise<ApprenticeProgress>
  provisioning?: ReviewProvisioning
}
