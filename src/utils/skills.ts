import type { ApprenticeSkill, Skill } from '../models/progress'
import type { SkillForm } from '../services/skillsAdministration'

export const skillKinds = ['Knowledge', 'Skill', 'Behaviour'] as const
export const evidenceLabels = { planned: 'Planned', developing: 'Developing', evidenced: 'Evidenced' } as const

export function evidenceCoverage(records: readonly Pick<ApprenticeSkill, 'stage'>[]) {
  const assigned = records.length
  const evidenced = records.filter(row => row.stage === 'evidenced').length
  const developing = records.filter(row => row.stage === 'developing').length
  return { assigned, evidenced, developing, planned: assigned - evidenced - developing, gap: assigned - evidenced,
    rate: assigned ? Math.round(evidenced * 100 / assigned) : null }
}

export function evidenceByKind(records: readonly ApprenticeSkill[], skills: readonly Skill[]) {
  const kinds = new Map(skills.map(skill => [skill.id, skill.kind]))
  const groups = new Map([...skillKinds, 'Catalogue unavailable'].map(kind => [kind, [] as ApprenticeSkill[]]))
  for (const record of records) groups.get(kinds.get(record.skillId) ?? 'Catalogue unavailable')?.push(record)
  return [...groups].map(([kind, rows]) => ({ kind, ...evidenceCoverage(rows) }))
}

export function validateSkill(input: SkillForm) {
  const values = { ...input, name: input.name.trim(), reference: input.reference.trim(), description: input.description.trim() }
  const errors: Partial<Record<keyof SkillForm, string>> = {}
  if (!values.name || values.name.length > 160) errors.name = 'Enter a skill name of up to 160 characters.'
  if (!values.reference || values.reference.length > 80) errors.reference = 'Enter a catalogue reference of up to 80 characters.'
  if (!skillKinds.includes(values.kind)) errors.kind = 'Select a skill classification.'
  if (values.description.length > 1000) errors.description = 'Use up to 1,000 characters.'
  return { values, errors }
}
