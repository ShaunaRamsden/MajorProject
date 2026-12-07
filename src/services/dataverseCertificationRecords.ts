import type { Certification } from '../models/progress'
import { Shaunar_certificationrecordsshaunar_certificationstatus as statuses, type Shaunar_certificationrecords } from '../generated/models/Shaunar_certificationrecordsModel'
import { Shaunar_certificationrecordsService as Certifications } from '../generated/services/Shaunar_certificationrecordsService'
import { choice, dateOnly, guid, listDataverseRows, text } from './dataverseReads'
import type { CertificationDetails } from './certificationAdministration'

const statusMap = { Planned: 'planned', 'In progress': 'in-progress', Achieved: 'achieved' } as const
const parent = '_shaunar_apprentice_value'
const certificationDates = ['shaunar_targetcompletiondate', 'shaunar_achievedon', 'shaunar_expirydate']
export const certificationMetricsColumns = [parent, 'shaunar_certificationstatus', ...certificationDates]

export function mapCertificationDates(row: Pick<Shaunar_certificationrecords, 'shaunar_certificationstatus' | 'shaunar_targetcompletiondate' | 'shaunar_achievedon' | 'shaunar_expirydate'>): Pick<Certification, 'status' | 'targetOn' | 'achievedOn' | 'expiresOn'> {
  return {
    status: statusMap[choice(statuses, row.shaunar_certificationstatus)],
    targetOn: row.shaunar_targetcompletiondate == null ? null : dateOnly(row.shaunar_targetcompletiondate),
    achievedOn: row.shaunar_achievedon == null ? null : dateOnly(row.shaunar_achievedon),
    expiresOn: row.shaunar_expirydate == null ? null : dateOnly(row.shaunar_expirydate),
  }
}

export async function readCertificationRecords(apprenticeIds: readonly string[], administration = false): Promise<CertificationDetails[]> {
  const records: CertificationDetails[] = []
  const columns = [...certificationMetricsColumns, 'shaunar_certificationrecordid', 'shaunar_certificationname', 'shaunar_provider']
  if (administration) columns.push('statecode', 'versionnumber')
  for (let offset = 0; offset < apprenticeIds.length; offset += 40) {
    const scope = new Set(apprenticeIds.slice(offset, offset + 40).map(guid))
    const filter = [...scope].map(id => `${parent} eq ${id}`).join(' or ')
    const rows = await listDataverseRows(Certifications.getAll, columns, filter)
    for (const row of rows) {
      const apprenticeId = guid(row[parent])
      if (!scope.has(apprenticeId)) throw new Error('Dataverse returned a certification outside the requested apprentice scope.')
      records.push({
        ...mapCertificationDates(row), id: guid(row.shaunar_certificationrecordid), apprenticeId,
        name: text(row.shaunar_certificationname), provider: text(row.shaunar_provider),
        ...(administration ? { active: row.statecode === 0, revision: row.versionnumber == null ? undefined : String(row.versionnumber) } : {}),
      })
    }
  }
  return records
}
