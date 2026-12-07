import type { ProgressService } from './progressService'
import type { ApprenticeAdministration } from './apprenticeAdministration'

export interface SignedInProfile {
  fullName: string
  firstName: string
}

export interface CohortApprentice {
  id: string
  name: string
  programme: string
  average: number | null
  upcoming: number
  overdue: number
  achieved: number
  certifications: number
  evidenced: number
  skills: number
  managers?: string[]
}

export interface CohortOverview {
  apprentices: CohortApprentice[]
  assessments: number
  average: number | null
  assignmentsUnavailable: boolean
}

export type OverviewLoader = () => Promise<CohortOverview>

export type WorkspaceResult =
  | {
      kind: 'ready'
      identity: SignedInProfile
      personal?: ProgressService
      manager?: OverviewLoader
      administrator?: OverviewLoader
      apprentices?: ApprenticeAdministration
    }
  | { kind: 'denied' }

export interface WorkspaceService {
  getWorkspace(): Promise<WorkspaceResult>
}
