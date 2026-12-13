import type { ReviewAdministration } from './reviewAdministration'
import type { SkillsAdministration, SkillsSnapshot } from './skillsAdministration'
import type { evidenceCoverage } from '../utils/skills'
import type { CertificationAdministration } from './certificationAdministration'
import type { MilestoneAdministration } from './milestoneAdministration'
import type { AcademicAdministration } from './academicAdministration'
import type { ProgressService } from './progressService'
import type { ApprenticeAdministration } from './apprenticeAdministration'
import type { ApprenticeProgress } from '../models/progress'
import type { ManagerAdministration } from './managerAdministration'

export interface SignedInProfile {
  fullName: string
  firstName: string
  workAccount?: string
  preferenceScope?: string
  loadPhoto?: () => Promise<Blob | undefined>
}

export interface CohortApprentice {
  id: string
  name: string
  programme: string
  average: number | null
  upcoming: number
  overdue: number
  completedMilestones?: number
  achieved: number
  certifications: number
  certificationSummary?: { planned: number; inProgress: number; expiring: number; expired: number; rate: number | null }
  skillCoverage?: ReturnType<typeof evidenceCoverage>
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
      managerSkills?: () => Promise<SkillsSnapshot>
      managerProfile?: (id: string) => Promise<ApprenticeProgress>
      administrator?: OverviewLoader
      apprentices?: ApprenticeAdministration
      managers?: ManagerAdministration
      academic?: AcademicAdministration
      milestones?: MilestoneAdministration
      certifications?: CertificationAdministration
      skills?: SkillsAdministration
      adminReviews?: ReviewAdministration
      managerReviews?: ReviewAdministration
    }
  | { kind: 'denied' }

export interface WorkspaceService {
  getWorkspace(): Promise<WorkspaceResult>
}
