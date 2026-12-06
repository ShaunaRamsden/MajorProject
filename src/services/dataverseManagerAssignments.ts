import { RetrieveSharedPrincipalsAndAccessService as Shares } from '../generated/services/RetrieveSharedPrincipalsAndAccessService'
import { SystemusersService as Users } from '../generated/services/SystemusersService'
import { guid, listDataverseRows, text } from './dataverseReads'

interface SharedUser {
  systemuserid: string
  fullname?: string
  isdisabled?: boolean
  systemuserroles_association?: { name: string }[]
}

export async function readManagerAssignments(apprenticeIds: string[]) {
  const sharesByApprentice = new Map<string, string[]>()
  for (let offset = 0; offset < apprenticeIds.length; offset += 6) {
    await Promise.all(apprenticeIds.slice(offset, offset + 6).map(async (id) => {
      const target = { '@odata.id': `shaunar_apprentices(${id})` }
      // SDK 1.6 serialises this object-typed OData query parameter with String(value).
      const reference = { ...target, toString: () => JSON.stringify(target) }
      const result = await Shares.RetrieveSharedPrincipalsAndAccess(reference)
      if (!result.success) throw result.error ?? new Error('Dataverse share lookup failed.')
      const shares = result.data?.PrincipalAccesses
      if (!Array.isArray(shares)) throw new Error('Invalid Dataverse share response.')
      const userIds = new Set<string>()
      for (const share of shares as { Principal?: Record<string, unknown>; AccessMask?: string }[]) {
        if (share.Principal?.['@odata.type'] === '#Microsoft.Dynamics.CRM.systemuser' &&
            share.AccessMask?.split(',').some((right) => right.trim() === 'ReadAccess')) {
          userIds.add(guid(share.Principal.systemuserid ?? share.Principal.ownerid))
        }
      }
      sharesByApprentice.set(id, [...userIds])
    }))
  }

  const sharedUserIds = [...new Set([...sharesByApprentice.values()].flat())]
  const managers = new Map<string, string>()
  for (let offset = 0; offset < sharedUserIds.length; offset += 40) {
    const ids = sharedUserIds.slice(offset, offset + 40)
    const filter = ids.map((id) => `systemuserid eq ${id}`).join(' or ')
    const users = await listDataverseRows(Users.getAll<SharedUser>, ['systemuserid', 'fullname', 'isdisabled'],
      filter, ['systemuserroles_association($select=name)'])
    const usersById = new Map(users.map((user) => [guid(user.systemuserid), user]))
    for (const id of ids) {
      const user = usersById.get(id)
      if (!user || !Array.isArray(user.systemuserroles_association)) {
        throw new Error('Dataverse did not return a complete manager role lookup.')
      }
      if (user.isdisabled === false && user.systemuserroles_association.some((role) => role.name === 'APSI Manager')) {
        managers.set(id, text(user.fullname))
      }
    }
  }
  return new Map([...sharesByApprentice].map(([id, users]) => [
    id, users.flatMap((user) => managers.get(user) ?? []).sort((a, b) => a.localeCompare(b, 'en-GB')),
  ]))
}
