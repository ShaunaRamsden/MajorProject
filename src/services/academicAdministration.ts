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
  'assessment' | 'module' | 'academicYear' | 'mark' | 'markedOn' | 'moduleCredits' | 'assessmentWeighting' | 'assessmentAttempt',
  string
>

export interface AcademicAdministration {
  list(): Promise<AcademicDirectoryData>
  get(id: string): Promise<AssessmentDetails>
  update?: (original: AssessmentDetails, values: AssessmentForm) => Promise<void>
}

export class AcademicSaveError extends Error {}
