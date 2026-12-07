import type { ApprenticeDetail, ApprenticeFormValues, ApprenticeProfile, OrganisationalAccount } from '../models/apprenticeAdministration'

export interface ApprenticeAdministration {
  canOnboard: boolean
  list(): Promise<ApprenticeProfile[]>
  getProfile(id: string): Promise<ApprenticeProfile>
  getDetail(id: string): Promise<ApprenticeDetail>
  findAccount(email: string): Promise<OrganisationalAccount>
  create(values: ApprenticeFormValues, selected: OrganisationalAccount): Promise<string>
  update(original: ApprenticeProfile, values: ApprenticeFormValues): Promise<void>
}

export class ApprenticeAdministrationError extends Error {
  constructor(readonly kind: 'invalid' | 'duplicate' | 'not-found' | 'conflict' | 'denied' | 'unavailable', message: string) {
    super(message)
  }
}

export function apprenticeErrorMessage(error: unknown, fallback: string) {
  return error instanceof ApprenticeAdministrationError
    ? error.message
    : fallback
}
