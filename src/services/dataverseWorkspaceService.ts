import { hasAssignmentBinding } from './dataverseAssignmentOperation'
import { readManagerApprenticeIds } from './dataverseManagerAssignments'
import { createReviewReader } from './dataverseReviews'
import { readAssignedSkills } from './dataverseSkillRecords'
import { dataverseSkillsAdministration } from './dataverseSkillsAdministration'
import { dataverseCertificationAdministration } from './dataverseCertificationAdministration'
import { dataverseMilestoneAdministration } from './dataverseMilestoneAdministration'
import { loadAccountPhoto } from './accountPhoto'
import { createAcademicAdministration } from './dataverseAcademicAdministration'
import { getContext } from '@microsoft/power-apps/app'
import { RetrieveUserPrivilegesService } from '../generated/services/RetrieveUserPrivilegesService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { WhoAmIService } from '../generated/services/WhoAmIService'
import { readCohort } from './dataverseCohort'
import { createApprenticeAdministration } from './dataverseApprenticeAdministration'
import { dataverseManagerAdministration } from './dataverseManagerAdministration'
import { readManagerProgress } from './dataverseManagerProgress'
import { readPersonalProgress, readProgress } from './dataverseProgressService'
import { denied, guid, listDataverseRows, text } from './dataverseReads'
import { createPreferenceScope } from './preferences'
import type { WorkspaceService } from './workspaceService'

async function checkAdministration(userId: string) {
  const result = await RetrieveUserPrivilegesService.RetrieveUserPrivileges(userId)
  if (!result.success) throw result.error ?? new Error('Dataverse privilege check failed.')
  const privileges = result.data?.RolePrivileges
  if (!Array.isArray(privileges)) throw new Error('Invalid Dataverse privilege response.')

  const globalPrivileges = new Set<unknown>()
  const effectivePrivileges = new Set<unknown>()
  for (const privilege of privileges as unknown[]) {
    if (typeof privilege !== 'object' || privilege === null ||
        !('Depth' in privilege) || !('PrivilegeName' in privilege)) {
      throw new Error('Invalid Dataverse privilege.')
    }
    if (privilege.Depth === 'Global') globalPrivileges.add(privilege.PrivilegeName)
    if (['Basic', 'Local', 'Deep', 'Global'].includes(String(privilege.Depth))) {
      effectivePrivileges.add(privilege.PrivilegeName)
    }
  }
  return {
    canAdminister: ['Write', 'Share', 'Assign'].every((operation) => globalPrivileges.has(`prv${operation}shaunar_Apprentice`)),
    canReadAcademic: effectivePrivileges.has('prvReadshaunar_AcademicAssessmentRecord'),
    canEditAcademic: globalPrivileges.has('prvWriteshaunar_AcademicAssessmentRecord'),
    canReadReviews: effectivePrivileges.has('prvReadshaunar_ApprenticeReview'),
    canReadSkills: ['prvReadshaunar_Skill', 'prvReadshaunar_ApprenticeSkill'].every(name => effectivePrivileges.has(name)),
    canReadCertifications: effectivePrivileges.has('prvReadshaunar_CertificationRecord'),
    canReadMilestones: effectivePrivileges.has('prvReadshaunar_ApprenticeMilestone'),
    canOnboard: ['prvCreateshaunar_Apprentice', 'prvAppendshaunar_Apprentice', 'prvReadUser', 'prvAppendToUser']
      .every((name) => effectivePrivileges.has(name)),
  }
}

async function readProfiles() {
  const rows = await listDataverseRows(Apprentices.getAll, [
    'shaunar_apprenticeid', 'shaunar_fullname', 'shaunar_programme', '_shaunar_dataverseuser_value',
  ])
  return rows.map((row) => ({
    id: guid(row.shaunar_apprenticeid), name: text(row.shaunar_fullname), programme: text(row.shaunar_programme),
    userId: guid(row._shaunar_dataverseuser_value),
  })).sort((first, second) => first.name.localeCompare(second.name, 'en-GB'))
}

export const dataverseWorkspaceService: WorkspaceService = {
  async getWorkspace() {
    try {
      const { user } = await getContext()
      const fullName = user?.fullName?.trim()
      if (!fullName || (!user.systemUserId && !user.objectId)) return { kind: 'denied' }

      const caller = await WhoAmIService.WhoAmI()
      if (!caller.success) throw caller.error ?? new Error('Dataverse identity check failed.')
      const userId = guid(caller.data?.UserId)
      if (user.systemUserId && guid(user.systemUserId) !== userId) return { kind: 'denied' }

      const [profiles, { canAdminister, canOnboard, canReadAcademic, canEditAcademic, canReadMilestones, canReadCertifications, canReadSkills, canReadReviews }] = await Promise.all([
        readProfiles(),
        checkAdministration(userId),
      ])
      const personalProfiles = profiles.filter((profile) => profile.userId === userId)
      if (personalProfiles.length > 1) throw new Error('Multiple Dataverse profiles match the signed-in user.')
      async function scopeManagerProfiles(rows: Awaited<ReturnType<typeof readProfiles>>) {
        const other = rows.filter(profile => profile.userId !== userId)
        if (!hasAssignmentBinding) return other
        const assigned = await readManagerApprenticeIds(other.map(profile => profile.id), userId)
        return other.filter(profile => assigned.has(profile.id))
      }
      const otherProfiles = await scopeManagerProfiles(profiles).catch((error: unknown) => {
        if (canAdminister || personalProfiles.length) return []
        throw error
      })
      const loadManagerProfiles = async () => scopeManagerProfiles(await readProfiles())
      const managerProgress = async (id: string) => {
        const currentProfiles = await loadManagerProfiles()
        return readManagerProgress(id, new Set(currentProfiles.map(profile => profile.id)), userId)
      }
      const adminApprentices = canAdminister ? createApprenticeAdministration(canOnboard) : undefined
      if (!canAdminister && !personalProfiles.length && !otherProfiles.length) return { kind: 'denied' }

      const photoAccountId = user.objectId
      const preferenceScope = await createPreferenceScope(userId, user.objectId)
      return {
        kind: 'ready',
        identity: {
          fullName,
          workAccount: user.userPrincipalName?.trim() || undefined,
          preferenceScope,
          firstName: fullName.split(/\s+/)[0] ?? fullName,
          ...(photoAccountId ? { loadPhoto: () => loadAccountPhoto(guid(photoAccountId)) } : {}),
        },
        personal: personalProfiles.length ? { getCurrentProgress: () => readPersonalProgress(userId) } : undefined,
        manager: otherProfiles.length ? async () => readCohort(await loadManagerProfiles(), false) : undefined,
        managerSkills: otherProfiles.length && canReadSkills ? async () => {
          const apprentices = await loadManagerProfiles()
          return { apprentices, ...await readAssignedSkills(apprentices.map(row => row.id)) }
        } : undefined,
        managerProfile: otherProfiles.length ? managerProgress : undefined,
        managerReviews: otherProfiles.length && canReadReviews ? createReviewReader(loadManagerProfiles, managerProgress, false) : undefined,
        adminReviews: adminApprentices && canReadReviews ? createReviewReader(readProfiles,
          async id => readProgress(await adminApprentices.getProfile(id)), true) : undefined,
        administrator: canAdminister ? async () => readCohort(await readProfiles(), true) : undefined,
        apprentices: adminApprentices,
        managers: canAdminister ? dataverseManagerAdministration : undefined,
        skills: canAdminister && canReadSkills ? dataverseSkillsAdministration : undefined,
        certifications: canAdminister && canReadCertifications ? dataverseCertificationAdministration : undefined,
        milestones: canAdminister && canReadMilestones ? dataverseMilestoneAdministration : undefined,
        academic: canAdminister && canReadAcademic ? createAcademicAdministration(canEditAcademic) : undefined,
      }
    } catch (error) {
      if (denied(error)) return { kind: 'denied' }
      throw error
    }
  },
}
