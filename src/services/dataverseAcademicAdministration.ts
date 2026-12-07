import type { Shaunar_academicassessmentrecords as AssessmentRow, Shaunar_academicassessmentrecordsBase as AssessmentBase } from '../generated/models/Shaunar_academicassessmentrecordsModel'
import { Shaunar_academicassessmentrecordsService as Academic } from '../generated/services/Shaunar_academicassessmentrecordsService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { assessmentIdentity, validateAssessment } from '../utils/academicAdministration'
import { AcademicSaveError, type AcademicAdministration } from './academicAdministration'
import { academicColumns, mapAcademicRecord } from './dataverseAcademicRecords'
import { denied, guid, listDataverseRows, text } from './dataverseReads'

type ReadRow = AssessmentRow & { _ownerid_value?: string; '@odata.etag'?: string }
const parentColumns = ['shaunar_apprenticeid', 'shaunar_fullname']
const recordColumns = [...academicColumns, 'statecode', 'versionnumber']
const parentFilter = (id: string) => `_shaunar_apprentice_value eq ${id}`

const editableColumns = {
  assessment: 'shaunar_assessment', module: 'shaunar_module', academicYear: 'shaunar_academicyear',
  mark: 'shaunar_mark', markedOn: 'shaunar_markedon', moduleCredits: 'shaunar_modulecredits',
  assessmentWeighting: 'shaunar_assessmentweighting', assessmentAttempt: 'shaunar_assessmentattempt',
} as const

function assessmentDetails(row: ReadRow, parents: ReadonlyMap<string, string>) {
  const record = mapAcademicRecord(row)
  const apprenticeName = parents.get(record.apprenticeId)
  if (!apprenticeName) throw new Error('Dataverse returned an assessment outside the permitted apprentice scope.')
  return { ...record, apprenticeName, active: row.statecode === 0,
    revision: row['@odata.etag'] ?? (row.versionnumber == null ? null : String(row.versionnumber)) }
}

async function readAssessment(id: string) {
  const result = await Academic.get<ReadRow>(guid(id), { select: [...recordColumns, '_ownerid_value'] })
  if (!result.success) throw result.error ?? new Error('Dataverse assessment read failed.')
  const row = result.data
  if (!row || guid(row.shaunar_academicassessmentrecordid) !== id) throw new Error('Unexpected assessment returned.')
  return row
}

async function readParent(id: string) {
  const result = await Apprentices.get<{
    shaunar_apprenticeid: string
    shaunar_fullname: string
    _shaunar_dataverseuser_value?: string
    _ownerid_value?: string
  }>(id, { select: [...parentColumns, '_shaunar_dataverseuser_value', '_ownerid_value'] })
  if (!result.success) throw result.error ?? new Error('Dataverse apprentice read failed.')
  if (!result.data || guid(result.data.shaunar_apprenticeid) !== id) throw new Error('Unexpected apprentice returned.')
  return result.data
}

export function createAcademicAdministration(canEdit: boolean): AcademicAdministration {
  return {
    async list() {
      const parents = await listDataverseRows(Apprentices.getAll, parentColumns)
      const apprentices = parents.map((row) => ({ id: guid(row.shaunar_apprenticeid), name: text(row.shaunar_fullname) }))
      const records = []
      for (let offset = 0; offset < apprentices.length; offset += 40) {
        const batch = apprentices.slice(offset, offset + 40)
        const scope = new Map(batch.map(({ id, name }) => [id, name]))
        const filter = batch.map(({ id }) => parentFilter(id)).join(' or ')
        const rows = await listDataverseRows(Academic.getAll, recordColumns, filter)
        records.push(...rows.map((row) => assessmentDetails(row, scope)))
      }
      return { records, apprentices }
    },
    async get(id) {
      const row = await readAssessment(guid(id))
      const parent = await readParent(guid(row._shaunar_apprentice_value))
      return assessmentDetails(row, new Map([[parent.shaunar_apprenticeid.toLowerCase(), text(parent.shaunar_fullname)]]))
    },
    update: canEdit ? async (original, values) => {
      const id = guid(original.id)
      const row = await readAssessment(id)
      const parentId = guid(row._shaunar_apprentice_value)
      if (parentId !== original.apprenticeId) throw new AcademicSaveError('The linked apprentice changed. Reload the assessment.')
      const parent = await readParent(parentId)
      const scope = new Map([[parentId, text(parent.shaunar_fullname)]])
      const current = assessmentDetails(row, scope)
      if (!current.active) throw new AcademicSaveError('Inactive assessments cannot be edited.')
      if (row._ownerid_value == null || parent._ownerid_value == null || parent._shaunar_dataverseuser_value == null ||
          guid(row._ownerid_value) !== guid(parent._ownerid_value) ||
          guid(parent._ownerid_value) !== guid(parent._shaunar_dataverseuser_value)) {
        throw new AcademicSaveError('The assessment and apprentice ownership could not be verified. Review the Dataverse records before editing.')
      }
      if (!original.revision || original.revision !== current.revision) {
        throw new AcademicSaveError('The assessment changed since it was loaded. Reload it before saving.')
      }
      const { fields, errors } = validateAssessment(values, current)
      if (Object.keys(errors).length) throw new AcademicSaveError('Check the assessment fields before saving.')
      if (assessmentIdentity(fields) !== assessmentIdentity(current)) {
        const others = await listDataverseRows(Academic.getAll, academicColumns, parentFilter(parentId))
        for (const other of others.map(mapAcademicRecord)) {
          if (other.apprenticeId !== parentId) throw new Error('Dataverse returned an assessment outside the apprentice scope.')
          if (other.id !== id && assessmentIdentity(other) === assessmentIdentity(fields)) {
            throw new AcademicSaveError('This apprentice already has an assessment for that title, module, year and attempt.')
          }
        }
      }
      const changedFields = (Object.keys(editableColumns) as (keyof typeof editableColumns)[])
        .filter((key) => fields[key] !== current[key])
      if (!changedFields.length) return
      const changed = Object.fromEntries(changedFields.map((key) => [editableColumns[key], fields[key]]))
      // Repeat the revision check after the duplicate query. The SDK sends If-Match: *.
      const latest = assessmentDetails(await readAssessment(id), scope)
      if (current.revision !== latest.revision) {
        throw new AcademicSaveError('The assessment changed while it was being checked. Reload it before saving.')
      }
      // The generated type omits null for optional columns. Dataverse uses null to clear them.
      const result = await Academic.update(id, changed as Partial<AssessmentBase>)
      if (!result.success) {
        if (denied(result.error)) throw new AcademicSaveError('Dataverse denied permission to edit this assessment.')
        throw result.error ?? new Error('Dataverse assessment update failed.')
      }
      const savedRow = await readAssessment(id)
      const saved = mapAcademicRecord(savedRow)
      if (saved.apprenticeId !== parentId || savedRow._ownerid_value?.toLowerCase() !== guid(row._ownerid_value) ||
          savedRow.statecode !== row.statecode || changedFields.some((key) => saved[key] !== fields[key])) {
        throw new AcademicSaveError('Dataverse did not confirm the saved values or record ownership. Reopen the assessment to review it.')
      }
    } : undefined,
  }
}
