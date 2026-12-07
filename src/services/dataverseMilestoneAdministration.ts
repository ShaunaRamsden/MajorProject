import { Shaunar_apprenticemilestonesService as Milestones } from '../generated/services/Shaunar_apprenticemilestonesService'
import { Shaunar_apprenticemilestonesshaunar_category as categories } from '../generated/models/Shaunar_apprenticemilestonesModel'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { choice, dateOnly, guid, listDataverseRows, text } from './dataverseReads'
import type { MilestoneAdministration } from './milestoneAdministration'

export const dataverseMilestoneAdministration: MilestoneAdministration = {
  async list() {
    const parents = await listDataverseRows(Apprentices.getAll, ['shaunar_apprenticeid', 'shaunar_fullname'])
    const apprentices = parents.map((row) => ({ id: guid(row.shaunar_apprenticeid), name: text(row.shaunar_fullname) }))
    const records = []
    for (let offset = 0; offset < apprentices.length; offset += 40) {
      const scope = new Set(apprentices.slice(offset, offset + 40).map((row) => row.id))
      const filter = [...scope].map((id) => `_shaunar_apprentice_value eq ${id}`).join(' or ')
      const rows = await listDataverseRows(Milestones.getAll, ['shaunar_apprenticemilestoneid', '_shaunar_apprentice_value',
        'shaunar_title', 'shaunar_category', 'shaunar_description', 'shaunar_dueon', 'shaunar_completedon', 'statecode', 'versionnumber'], filter)
      for (const row of rows) {
        const apprenticeId = guid(row._shaunar_apprentice_value)
        if (!scope.has(apprenticeId)) throw new Error('Dataverse returned a milestone outside the permitted apprentice scope.')
        records.push({ id: guid(row.shaunar_apprenticemilestoneid), apprenticeId, title: text(row.shaunar_title),
          category: choice(categories, row.shaunar_category), description: row.shaunar_description ?? null,
          dueOn: row.shaunar_dueon == null ? null : dateOnly(row.shaunar_dueon),
          completedOn: row.shaunar_completedon == null ? null : dateOnly(row.shaunar_completedon),
          active: row.statecode === 0, revision: row.versionnumber == null ? undefined : String(row.versionnumber) })
      }
    }
    return { records, apprentices }
  },
}
