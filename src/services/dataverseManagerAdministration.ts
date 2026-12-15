import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { SystemusersService as Users } from '../generated/services/SystemusersService'
import { guid, listDataverseRows, text } from './dataverseReads'
import { hasAssignmentBinding } from './dataverseAssignmentOperation'
import { readAssignmentRows } from './dataverseManagerAssignments'
import type { AssignmentManager, ManagerAdministration } from './managerAdministration'

async function loadManagers(): Promise<AssignmentManager[]> {
  const users = await listDataverseRows(Users.getAll, [
    'systemuserid', 'fullname', 'isdisabled', 'islicensed', 'accessmode', 'applicationid', 'azureactivedirectoryobjectid',
  ], "systemuserroles_association/any(role:role/name eq 'APSI Manager')")
  return users.map((user) => ({
    id: guid(user.systemuserid), name: text(user.fullname),
    eligible: user.isdisabled === false && user.islicensed === true && user.accessmode === 0 &&
      !user.applicationid && Boolean(user.azureactivedirectoryobjectid),
  }))
}

async function readApprentices() {
  const rows = await listDataverseRows(Apprentices.getAll, [
    'shaunar_apprenticeid', 'shaunar_fullname', 'shaunar_apprenticereference', 'shaunar_programme', 'statecode',
  ])
  return rows.map((row) => ({
    id: guid(row.shaunar_apprenticeid), name: text(row.shaunar_fullname), reference: text(row.shaunar_apprenticereference),
    programme: text(row.shaunar_programme), active: row.statecode === 0,
  }))
}

export const dataverseManagerAdministration: ManagerAdministration = {
  async load() {
    const [managers, apprentices] = await Promise.all([loadManagers(), readApprentices()])
    const assignments = hasAssignmentBinding ? await readAssignmentRows(apprentices.map(row => row.id), true) : undefined
    return {
      managers,
      apprentices: apprentices.map(row => {
        const assignment = assignments?.get(row.id)
        return {
          ...row,
          managerIds: assignment?.managerId ? [assignment.managerId] : [],
          state: assignment?.state ?? 'review',
          revision: assignment?.revision,
        }
      }),
    }
  },
}
