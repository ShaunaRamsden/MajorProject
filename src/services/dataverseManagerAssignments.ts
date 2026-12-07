import { SystemusersService as Users } from '../generated/services/SystemusersService'
import { guid, listDataverseRows, text } from './dataverseReads'
import { readDirectUserShares } from './dataverseRecordShares'

interface SharedUser {
  systemuserid: string
  fullname?: string
  isdisabled?: boolean
  systemuserroles_association?: { name: string }[]
}

export async function readManagerAssignments(apprenticeIds: string[]) {
  const assignments = await readManagerIdentities(apprenticeIds)
  return new Map([...assignments].map(([id, managers]) => [id, managers.map(manager => manager.name)]))
}

export async function readManagerIdentities(apprenticeIds: string[]) {
  const sharesByApprentice = new Map<string, string[]>()
  for (let offset = 0; offset < apprenticeIds.length; offset += 6) {
    await Promise.all(apprenticeIds.slice(offset, offset + 6).map(async (id) => {
      const shares = await readDirectUserShares('shaunar_apprentices', id)
      const userIds = shares.filter(({ rights }) => rights.includes('ReadAccess')).map(({ id }) => id)
      sharesByApprentice.set(id, [...new Set(userIds)])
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
    id, users.flatMap(user => {
      const name = managers.get(user)
      return name ? [{ id: user, name }] : []
    }).sort((a, b) => a.name.localeCompare(b.name, 'en-GB')),
  ]))
}
