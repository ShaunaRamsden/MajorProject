import type { AcademicRecord } from '../models/progress'

export interface AssessmentDetails extends AcademicRecord {
  apprenticeName: string
  active: boolean
  revision: string | null
}

export interface AcademicDirectoryData {
  records: AssessmentDetails[]
  apprentices: { id: string; name: string }[]
}

export type AssessmentForm = Record<
  'assessment' | 'module' | 'academicYear' | 'mark' | 'markedOn' | 'moduleCredits' | 'assessmentWeighting' | 'assessmentAttempt' | 'submissionDueOn' | 'submittedOn',
  string
>

export interface AssessmentCreationCommand {
  requestId: string
  apprenticeId: string
  expectedRevision: string
  values: AssessmentForm
}

export interface AssessmentProvisioning {
  candidates(): Promise<{ id: string; name: string; revision: string }[]>
  create(command: AssessmentCreationCommand): Promise<
    { kind: 'verified'; requestId: string; apprenticeId: string; assessmentId: string } |
    { kind: 'denied' | 'conflict' | 'rolled-back' | 'unverified' }
  >
  update: NonNullable<AcademicAdministration['update']>
}

export interface AcademicAdministration {
  provisioning?: AssessmentProvisioning
  list(): Promise<AcademicDirectoryData>
  get(id: string): Promise<AssessmentDetails>
  update?: (original: AssessmentDetails, values: AssessmentForm) => Promise<void>
}

export class AcademicSaveError extends Error {}
