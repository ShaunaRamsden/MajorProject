import type { IOperationResult } from '@microsoft/power-apps/data'
import type { IGetAllOptions } from '../generated/models/CommonModels'

const guidPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

export function guid(value: unknown) {
  if (typeof value !== 'string' || !guidPattern.test(value)) throw new Error('Invalid Dataverse record ID.')
  return value.toLowerCase()
}

export function text(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing Dataverse text value.')
  return value
}

export function number(value: unknown, minimum: number, maximum: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error('Invalid Dataverse number.')
  }
  return value
}

export function dateOnly(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.0+)?Z)?$/.test(value)) {
    throw new Error('Invalid Dataverse calendar date.')
  }
  const day = value.slice(0, 10)
  const parsed = new Date(day)
  if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new Error('Invalid Dataverse calendar date.')
  }
  return day
}

export function choice<T extends string>(values: Readonly<Record<number, T>>, value: number): T {
  const label = values[value]
  if (typeof value !== 'number' || label === undefined) throw new Error('Unknown Dataverse Choice value.')
  return label
}

export function denied(error: unknown) {
  return typeof error === 'object' && error !== null && 'status' in error &&
    (error.status === 401 || error.status === 403)
}

export async function listDataverseRows<T>(
  read: (options: IGetAllOptions) => Promise<IOperationResult<T[]>>,
  select: string[],
  filter?: string,
  expand?: string[],
) {
  const rows: T[] = []
  const seen = new Set<string>()
  let skipToken: string | undefined

  do {
    const page = await read({ select, filter, expand, skipToken, maxPageSize: 100 })
    if (!page.success) throw page.error ?? new Error('Dataverse query failed.')
    if (!Array.isArray(page.data)) throw new Error('Invalid Dataverse page.')
    rows.push(...page.data)
    skipToken = page.skipToken
    if (skipToken) {
      if (seen.has(skipToken)) throw new Error('Dataverse repeated a continuation token.')
      seen.add(skipToken)
    } else if (page.nextLink) {
      throw new Error('Dataverse returned an unsupported continuation for this query.')
    }
  } while (skipToken)

  return rows
}
