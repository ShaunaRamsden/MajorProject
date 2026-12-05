import type { ApprenticeProgress } from '../models/progress'

export type ProgressResult =
  | { kind: 'ready'; progress: ApprenticeProgress; today: string }
  | { kind: 'empty' }
  | { kind: 'denied' }

export interface ProgressService {
  getCurrentProgress(): Promise<ProgressResult>
}
