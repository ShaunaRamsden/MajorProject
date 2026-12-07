import type { Apprentice, ApprenticeProgress } from './progress'

export const apprenticeshipStatuses = ['Active', 'On Hold', 'Completed', 'Withdrawn'] as const
export type ApprenticeshipStatus = typeof apprenticeshipStatuses[number]
export type StoredApprenticeshipStatus = ApprenticeshipStatus | 'Planned'

export interface ApprenticeProfile extends Apprentice {
  reference: string
  pathway: string
  startDate: string
  expectedCompletionDate: string
  status: StoredApprenticeshipStatus
  active: boolean
  version: string
}

export interface ApprenticeFormValues {
  fullName: string
  preferredName: string
  reference: string
  programme: string
  pathway: string
  level: string
  startDate: string
  expectedCompletionDate: string
  status: StoredApprenticeshipStatus
}

export interface OrganisationalAccount {
  id: string
  name: string
  email: string
}

export interface ApprenticeDetail {
  profile: ApprenticeProfile
  account?: OrganisationalAccount
  managers?: string[]
  progress: ApprenticeProgress
}
