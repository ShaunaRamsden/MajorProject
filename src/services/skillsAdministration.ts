import type { ApprenticeSkill, Skill } from '../models/progress'

export type CatalogueSkill = Skill & { active?: boolean; revision?: string }
export type SkillAssignment = ApprenticeSkill & { active?: boolean; revision?: string }
export type SkillForm = Pick<Skill, 'name' | 'kind'> & { reference: string; description: string }
export type SkillStage = ApprenticeSkill['stage']

export type SkillCommand =
  | { kind: 'add-skill'; requestId: string; values: SkillForm }
  | { kind: 'edit-skill'; requestId: string; id: string; expectedRevision: string; values: SkillForm }
  | { kind: 'assign-skill'; requestId: string; apprenticeId: string; skillId: string; expectedRevision: string; stage: SkillStage }
  | { kind: 'update-stage'; requestId: string; id: string; expectedRevision: string; stage: SkillStage }

export interface SkillsSnapshot {
  skills: CatalogueSkill[]
  assignments: SkillAssignment[]
  apprentices: { id: string; name: string }[]
}

export interface SkillsProvisioning {
  candidates(): Promise<{ id: string; name: string; revision: string }[]>
  save(command: SkillCommand): Promise<
    { kind: 'verified'; requestId: string; id: string } |
    { kind: 'denied' | 'conflict' | 'duplicate' | 'rolled-back' | 'unverified' }
  >
}

export interface SkillsAdministration {
  list(): Promise<SkillsSnapshot>
  provisioning?: SkillsProvisioning
}
