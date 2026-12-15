import { SystemusersService as Users } from '../generated/services/SystemusersService'
import { hasAssignmentBinding, readAssignmentScope } from './dataverseAssignmentOperation'
import { guid, listDataverseRows, text } from './dataverseReads'
import type { ApprenticeAssignment } from './managerAdministration'

interface AssignmentRow {
  state: ApprenticeAssignment['state']
  managerId: string | null
  revision?: string
}

export async function readAssignmentRows(apprenticeIds: string[], administrator: boolean) {
  const ids = [...new Set(apprenticeIds.map(guid))]
  if (ids.length && !hasAssignmentBinding) throw new Error('Manager assignments are unavailable.')
  const rows = new Map<string, AssignmentRow>()
  for (let offset = 0; offset < ids.length; offset += 40) {
    const batch = ids.slice(offset, offset + 40)
    const result = await readAssignmentScope(batch.join(','), administrator)
    if (!result.success) throw result.error ?? new Error('Manager assignments are unavailable.')
    const payload: unknown = JSON.parse(result.data.Assignments)
    if (!Array.isArray(payload)) throw new Error('Invalid Dataverse assignment response.')
    for (const row of payload as Record<string, unknown>[]) {
      const id = guid(row.apprenticeId)
      const { state } = row
      const managerId = row.managerId == null ? null : guid(row.managerId)
      const revision = row.revision == null ? undefined : guid(row.revision)
      if (!batch.includes(id) || rows.has(id) || (state !== 'assigned' && state !== 'unassigned' && state !== 'review') ||
          (state === 'assigned' && !managerId) || (state === 'unassigned' && managerId) ||
          (administrator ? (state === 'review') === Boolean(revision) : state !== 'assigned' || revision)) {
        throw new Error('Invalid Dataverse assignment response.')
      }
      rows.set(id, { state, managerId, revision })
    }
  }
  return rows
}

export async function readManagerApprenticeIds(apprenticeIds: string[], caller: string) {
  const rows = await readAssignmentRows(apprenticeIds, false)
  return new Set([...rows].filter(([, row]) => row.managerId === caller).map(([id]) => id))
}

export async function readManagerAssignments(apprenticeIds: string[]) {
  const assignments = await readManagerIdentities(apprenticeIds)
  return new Map([...assignments].map(([id, managers]) => [id, managers.map(manager => manager.name)]))
}

export async function readManagerIdentities(apprenticeIds: string[]) {
  const rows = await readAssignmentRows(apprenticeIds, true)
  const managers = new Map<string, string>()
  const managerIds = [...new Set([...rows.values()].flatMap(row => row.state === 'assigned' && row.managerId ? [row.managerId] : []))]
  for (let offset = 0; offset < managerIds.length; offset += 40) {
    const batch = managerIds.slice(offset, offset + 40)
    const users = await listDataverseRows(Users.getAll, ['systemuserid', 'fullname'],
      batch.map(id => `systemuserid eq ${id}`).join(' or '))
    for (const user of users) {
      const id = guid(user.systemuserid)
      if (!batch.includes(id) || managers.has(id)) throw new Error('Invalid Dataverse manager lookup.')
      managers.set(id, text(user.fullname))
    }
  }
  const identities = new Map<string, { id: string; name: string }[]>()
  for (const [id, row] of rows) {
    if (row.state === 'unassigned') identities.set(id, [])
    if (row.state === 'assigned' && row.managerId) {
      const name = managers.get(row.managerId)
      if (name) identities.set(id, [{ id: row.managerId, name }])
    }
  }
  return identities
}
