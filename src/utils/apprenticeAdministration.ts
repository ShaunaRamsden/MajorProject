import { apprenticeshipStatuses, type ApprenticeFormValues, type ApprenticeProfile } from '../models/apprenticeAdministration'

export const apprenticeTextLimits = { fullName: 150, preferredName: 80, reference: 80, programme: 150, pathway: 120 } as const

export const apprenticeFormDefaults: ApprenticeFormValues = {
  fullName: '', preferredName: '', reference: '', programme: '', pathway: '',
  level: '', startDate: '', expectedCompletionDate: '', status: 'Active',
}

export function profileToForm(profile: ApprenticeProfile): ApprenticeFormValues {
  const { fullName, preferredName, reference, programme, pathway, level, startDate, expectedCompletionDate, status } = profile
  return { fullName, preferredName, reference, programme, pathway, level: String(level), startDate, expectedCompletionDate, status }
}

export function normaliseApprentice(values: ApprenticeFormValues): ApprenticeFormValues {
  const { fullName, preferredName, reference, programme, pathway, level, ...rest } = values
  return {
    ...rest, fullName: fullName.trim(), preferredName: preferredName.trim(), reference: reference.trim(),
    programme: programme.trim(), pathway: pathway.trim(), level: level.trim(),
  }
}

function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1753-01-01') return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value
}

export function validateApprentice(input: ApprenticeFormValues, creating: boolean, preservePlanned = false) {
  const values = normaliseApprentice(input)
  const errors: Partial<Record<keyof ApprenticeFormValues, string>> = {}
  const required = {
    fullName: 'Enter a full name.', preferredName: 'Enter a preferred name.',
    reference: 'Enter an apprentice reference.', programme: 'Enter a programme.', pathway: undefined,
  }
  for (const field of Object.keys(apprenticeTextLimits) as (keyof typeof apprenticeTextLimits)[]) {
    if (!values[field]) errors[field] = required[field]
    if (values[field].length > apprenticeTextLimits[field]) {
      errors[field] = `Use ${apprenticeTextLimits[field]} characters or fewer.`
    }
  }
  if (creating && values.reference && !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(values.reference)) {
    errors.reference = 'Use an approved apprentice reference with letters, numbers, hyphens or underscores.'
  }
  if (!/^\d+$/.test(values.level) || Number(values.level) < 1 || Number(values.level) > 2147483647) {
    errors.level = 'Enter a positive whole number within the Dataverse range.'
  }
  if (!calendarDate(values.startDate)) errors.startDate = 'Enter a valid start date.'
  if (!calendarDate(values.expectedCompletionDate)) {
    errors.expectedCompletionDate = 'Enter a valid expected completion date.'
  } else if (!errors.startDate && values.expectedCompletionDate < values.startDate) {
    errors.expectedCompletionDate = 'Expected completion must be on or after the start date.'
  }
  const statusValid = values.status === 'Planned' ? !creating && preservePlanned : apprenticeshipStatuses.includes(values.status)
  if (!statusValid) errors.status = 'Select an apprenticeship status.'
  return errors
}

export type ApprenticeSort = 'fullName' | 'reference' | 'programme' | 'pathway' | 'status' | 'startDate'

export interface ApprenticeFilters {
  query: string
  programme: string
  pathway: string
  status: string
}

const collator = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' })

export const missingPathway = 'No pathway recorded'

export function selectApprentices(
  profiles: ApprenticeProfile[], filters: ApprenticeFilters, sort: ApprenticeSort, ascending: boolean,
) {
  const search = filters.query.toLocaleLowerCase('en-GB').trim()
  return profiles.filter((profile) =>
    (!filters.programme || profile.programme === filters.programme) &&
    (!filters.pathway || (profile.pathway || missingPathway) === filters.pathway) &&
    (!filters.status || profile.status === filters.status) &&
    (!search || [profile.fullName, profile.preferredName, profile.reference, profile.programme, profile.pathway]
      .some((value) => value.toLocaleLowerCase('en-GB').includes(search))),
  ).sort((a, b) => {
    const direction = ascending ? 1 : -1
    return direction * collator.compare(a[sort], b[sort]) || collator.compare(a.reference, b.reference)
  })
}
