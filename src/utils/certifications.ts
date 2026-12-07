import type { Certification } from '../models/progress'
import type { CertificationForm } from '../services/certificationAdministration'
import { dateOnly } from '../services/dataverseReads'
import { shiftDays } from './dates'

export const expiryWarningDays = 30
export const certificationLabels = { planned: 'Planned', 'in-progress': 'In progress', achieved: 'Achieved' } as const
export const expiryLabels = { expiring: 'Expiring soon', expired: 'Expired', current: 'Current', unknown: 'Expiry unknown', pending: 'Awaiting achievement' } as const

type CertificationDates = Pick<Certification, 'status' | 'targetOn' | 'achievedOn' | 'expiresOn'>

export function certificationExpiry(row: CertificationDates, today: string, warningDays = expiryWarningDays): keyof typeof expiryLabels {
  if (row.status !== 'achieved') return 'pending'
  if (!row.expiresOn) return 'unknown'
  if (row.expiresOn < today) return 'expired'
  return row.expiresOn <= shiftDays(today, warningDays) ? 'expiring' : 'current'
}

export function certificationTarget(row: CertificationDates, today: string) {
  if (row.status === 'achieved' || !row.targetOn) return null
  if (row.targetOn < today) return 'Overdue target'
  return row.targetOn === today ? 'Target today' : 'Upcoming target'
}

export function certificationSummary(records: readonly CertificationDates[], today: string) {
  const total = records.length
  let achieved = 0, planned = 0, inProgress = 0, expiring = 0, expired = 0
  for (const row of records) {
    if (row.status === 'achieved') {
      achieved++
      const expiry = certificationExpiry(row, today)
      if (expiry === 'expiring') expiring++
      if (expiry === 'expired') expired++
    } else if (row.status === 'planned') planned++
    else inProgress++
  }
  return { total, achieved, planned, inProgress, expiring, expired, rate: total ? Math.round(achieved * 100 / total) : null }
}

export function validateCertification(input: CertificationForm, today: string, original?: CertificationDates) {
  const values = { ...input, name: input.name.trim(), provider: input.provider.trim() }
  const errors: Partial<Record<keyof CertificationForm, string>> = {}
  if (!values.name || values.name.length > 200) errors.name = 'Enter a certification title of up to 200 characters.'
  if (!values.provider || values.provider.length > 150) errors.provider = 'Enter a provider of up to 150 characters.'
  if (!Object.hasOwn(certificationLabels, values.status)) errors.status = 'Select a certification status.'
  for (const field of ['targetOn', 'achievedOn', 'expiresOn'] as const) {
    if (!values[field]) continue
    try {
      if (dateOnly(values[field]) !== values[field] || values[field] < '1753-01-01') throw new Error()
    } catch {
      errors[field] = 'Enter a valid calendar date.'
    }
  }
  if (values.status === 'achieved') {
    if ((!values.achievedOn && original?.status !== 'achieved') || (!errors.achievedOn && values.achievedOn > today)) {
      errors.achievedOn = 'Enter an achievement date on or before today.'
    }
    if (!errors.expiresOn && !errors.achievedOn && values.expiresOn && values.achievedOn && values.expiresOn < values.achievedOn) {
      errors.expiresOn = 'Expiry must be on or after achievement.'
    }
  } else {
    if (values.achievedOn) errors.achievedOn ??= 'An achievement date requires Achieved status.'
    if (values.expiresOn) errors.expiresOn ??= 'An expiry date requires Achieved status.'
  }
  if (original?.status === 'achieved') {
    if (values.status !== 'achieved') errors.status = 'Keep the recorded achievement status.'
    if (original.achievedOn && values.achievedOn !== original.achievedOn) errors.achievedOn = 'Keep the recorded achievement date.'
    if (original.expiresOn && values.expiresOn !== original.expiresOn) errors.expiresOn = 'Keep the recorded expiry date. Add a new record for a renewal.'
  }
  return { values, errors }
}
