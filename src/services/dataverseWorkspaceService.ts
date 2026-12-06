import { RetrieveUserPrivilegesService } from '../generated/services/RetrieveUserPrivilegesService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { denied, getDataverseUserId, guid, listDataverseRows, text } from './dataverseReads'
import type { WorkspaceService } from './workspaceService'

async function checkAdministration(userId: string) {
  const result = await RetrieveUserPrivilegesService.RetrieveUserPrivileges(userId)
  if (!result.success) throw result.error ?? new Error('Dataverse privilege check failed.')
  const privileges = result.data?.RolePrivileges
  if (!Array.isArray(privileges)) throw new Error('Invalid Dataverse privilege response.')

  const globalPrivileges = new Set<unknown>()
  for (const privilege of privileges as unknown[]) {
    if (typeof privilege !== 'object' || privilege === null ||
        !('Depth' in privilege) || !('PrivilegeName' in privilege)) {
      throw new Error('Invalid Dataverse privilege.')
    }
    if (privilege.Depth === 'Global') globalPrivileges.add(privilege.PrivilegeName)
  }
  return globalPrivileges.has('prvWriteshaunar_Apprentice') &&
    globalPrivileges.has('prvShareshaunar_Apprentice') &&
    globalPrivileges.has('prvAssignshaunar_Apprentice')
}

export const dataverseWorkspaceService: WorkspaceService = {
  async getWorkspace() {
    try {
      const userId = await getDataverseUserId()
      if (!userId) return { kind: 'denied' }
      const [profiles, administration] = await Promise.all([
        listDataverseRows(Apprentices.getAll, [
          'shaunar_apprenticeid', 'shaunar_fullname', 'shaunar_programme', '_shaunar_dataverseuser_value',
        ], `_shaunar_dataverseuser_value ne ${userId}`),
        checkAdministration(userId).then(
          (canAdminister) => ({ canAdminister, adminCheckFailed: false }),
          (error: unknown) => ({ canAdminister: false, adminCheckFailed: !denied(error) }),
        ),
      ])
      const apprentices = profiles.map((row) => {
        if (guid(row._shaunar_dataverseuser_value) === userId) {
          throw new Error('Dataverse returned the current profile in the workspace.')
        }
        return { id: guid(row.shaunar_apprenticeid), name: text(row.shaunar_fullname), programme: text(row.shaunar_programme) }
      }).sort((first, second) => first.name.localeCompare(second.name, 'en-GB'))
      return { kind: 'ready', apprentices, ...administration }
    } catch (error) {
      if (denied(error)) return { kind: 'denied' }
      throw error
    }
  },
}
