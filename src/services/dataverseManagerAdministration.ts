import { Shaunar_academicassessmentrecordsService as Academic } from '../generated/services/Shaunar_academicassessmentrecordsService'
import { Shaunar_apprenticemilestonesService as Milestones } from '../generated/services/Shaunar_apprenticemilestonesService'
import { Shaunar_apprenticereviewsService as Reviews } from '../generated/services/Shaunar_apprenticereviewsService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { Shaunar_apprenticeskillsService as Skills } from '../generated/services/Shaunar_apprenticeskillsService'
import { Shaunar_certificationrecordsService as Certifications } from '../generated/services/Shaunar_certificationrecordsService'
import { SystemusersService as Users } from '../generated/services/SystemusersService'
import { guid, listDataverseRows, text } from './dataverseReads'
import { readDirectUserShares } from './dataverseRecordShares'
import type { ApprenticeAssignment, AssignmentManager, ManagerAdministration } from './managerAdministration'

const relatedTables = [
  { read: Academic.getAll, entitySet: 'shaunar_academicassessmentrecords', idColumn: 'shaunar_academicassessmentrecordid' },
  { read: Milestones.getAll, entitySet: 'shaunar_apprenticemilestones', idColumn: 'shaunar_apprenticemilestoneid' },
  { read: Reviews.getAll, entitySet: 'shaunar_apprenticereviews', idColumn: 'shaunar_apprenticereviewid' },
  { read: Skills.getAll, entitySet: 'shaunar_apprenticeskills', idColumn: 'shaunar_apprenticeskillid' },
  { read: Certifications.getAll, entitySet: 'shaunar_certificationrecords', idColumn: 'shaunar_certificationrecordid' },
] as const

interface ProtectedRecord {
  entitySet: string
  id: string
  apprenticeId: string
}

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

async function protectedRows(apprentices: Awaited<ReturnType<typeof readApprentices>>) {
  const records: ProtectedRecord[] = apprentices.map(({ id }) => ({ entitySet: 'shaunar_apprentices', id, apprenticeId: id }))
  const parent = '_shaunar_apprentice_value'
  for (let offset = 0; offset < apprentices.length; offset += 40) {
    const ids = new Set(apprentices.slice(offset, offset + 40).map((row) => row.id))
    const filter = [...ids].map((id) => `${parent} eq ${id}`).join(' or ')
    const children = await Promise.all(relatedTables.map(async ({ read, entitySet, idColumn }) => {
      const rows = await listDataverseRows(read<Record<string, unknown>>, [idColumn, parent], filter)
      return rows.map((row) => {
        const apprenticeId = guid(row[parent])
        if (!ids.has(apprenticeId)) throw new Error('Dataverse returned a child outside the requested cohort.')
        return { entitySet, id: guid(row[idColumn]), apprenticeId }
      })
    }))
    records.push(...children.flat())
  }
  return records
}

async function auditAssignments(apprentices: Awaited<ReturnType<typeof readApprentices>>, managers: AssignmentManager[]) {
  const records = await protectedRows(apprentices)
  const knownManagers = new Map(managers.map((manager) => [manager.id, manager]))
  const observed = new Map<string, { id: string; readOnly: boolean }[][]>()
  for (let offset = 0; offset < records.length; offset += 8) {
    await Promise.all(records.slice(offset, offset + 8).map(async (record) => {
      const shares = (await readDirectUserShares(record.entitySet, record.id))
        .filter((share) => knownManagers.has(share.id))
        .map(({ id, rights }) => ({ id, readOnly: rights.length === 1 && rights[0] === 'ReadAccess' }))
      const apprenticeShares = observed.get(record.apprenticeId) ?? []
      apprenticeShares.push(shares)
      observed.set(record.apprenticeId, apprenticeShares)
    }))
  }

  return apprentices.map((row): ApprenticeAssignment => {
    const shares = observed.get(row.id)
    if (!shares?.length) throw new Error('The apprentice share could not be checked.')
    const managerIds = [...new Set(shares.flat().map(({ id }) => id))].sort()
    const primary = managerIds[0]
    const complete = primary && managerIds.length === 1 && knownManagers.get(primary)?.eligible &&
      shares.every((entries) => entries.length === 1 && entries[0]?.id === primary && entries[0]?.readOnly)
    return { ...row, managerIds, state: !managerIds.length ? 'unassigned' : complete ? 'assigned' : 'review' }
  })
}

export const dataverseManagerAdministration: ManagerAdministration = {
  async load() {
    const [managers, apprentices] = await Promise.all([loadManagers(), readApprentices()])
    return { managers, apprentices: await auditAssignments(apprentices, managers) }
  },
}
