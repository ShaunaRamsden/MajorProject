import type { MilestoneForm } from '../services/milestoneAdministration'
import { dateOnly } from '../services/dataverseReads'

export const milestoneCategories = ['Academic', 'Certification', 'Portfolio'] as const

export function validateMilestone(input: MilestoneForm, today: string) {
  const values = { ...input, title: input.title.trim(), description: input.description.trim() }
  const errors: Partial<Record<keyof MilestoneForm, string>> = {}
  if (!values.title || values.title.length > 200) errors.title = 'Enter a title of up to 200 characters.'
  if (values.description.length > 1000) errors.description = 'Use up to 1,000 characters.'
  if (!milestoneCategories.includes(values.category)) errors.category = 'Select a milestone category.'
  for (const field of ['dueOn', 'completedOn'] as const) {
    if (field === 'completedOn' && !values[field]) continue
    try {
      if (dateOnly(values[field]) !== values[field] || values[field] < '1753-01-01') throw new Error()
    } catch {
      errors[field] = 'Enter a valid calendar date.'
    }
  }
  if (values.completedOn > today && !errors.completedOn) errors.completedOn = 'Completion cannot be in the future.'
  return { values, errors }
}
