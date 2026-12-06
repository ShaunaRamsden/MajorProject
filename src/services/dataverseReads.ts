import { getContext } from '@microsoft/power-apps/app'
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

export function denied(error: unknown) {
  return typeof error === 'object' && error !== null && 'status' in error &&
    (error.status === 401 || error.status === 403)
}

export async function listDataverseRows<T>(
  read: (options: IGetAllOptions) => Promise<IOperationResult<T[]>>,
  select: string[],
  filter: string,
) {
  const rows: T[] = []
  const seen = new Set<string>()
  let skipToken: string | undefined

  do {
    const page = await read({ select, filter, skipToken, maxPageSize: 100 })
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

export async function getDataverseUserId() {
  const { user } = await getContext()
  return user?.systemUserId && guidPattern.test(user.systemUserId) ? guid(user.systemUserId) : undefined
}
