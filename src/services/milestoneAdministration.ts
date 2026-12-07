import type { Milestone } from '../models/progress'

export interface MilestoneDetails extends Milestone {
  revision?: string
  active?: boolean
}

export interface MilestoneForm {
  title: string
  description: string
  category: Milestone['category']
  dueOn: string
  completedOn: string
}

export type MilestoneCommand =
  | { kind: 'create'; requestId: string; apprenticeId: string; expectedRevision: string; values: MilestoneForm }
  | { kind: 'update'; requestId: string; id: string; expectedRevision: string; values: MilestoneForm }

export type MilestoneWriteResult =
  | { kind: 'verified'; requestId: string; id: string }
  | { kind: 'denied' | 'conflict' | 'rolled-back' | 'unverified' }

export interface MilestoneProvisioning {
  candidates(): Promise<{ id: string; name: string; revision: string }[]>
  save(command: MilestoneCommand): Promise<MilestoneWriteResult>
}

export interface MilestoneAdministration {
  list(): Promise<{ records: MilestoneDetails[]; apprentices: { id: string; name: string }[] }>
  provisioning?: MilestoneProvisioning
}
