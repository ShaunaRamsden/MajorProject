import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { readSkillAssignments, readSkillCatalogue } from './dataverseSkillRecords'
import { guid, listDataverseRows, text } from './dataverseReads'
import type { SkillsAdministration } from './skillsAdministration'

export const dataverseSkillsAdministration: SkillsAdministration = {
  async list() {
    const parents = await listDataverseRows(Apprentices.getAll, ['shaunar_apprenticeid', 'shaunar_fullname'])
    const apprentices = parents.map(row => ({ id: guid(row.shaunar_apprenticeid), name: text(row.shaunar_fullname) }))
      .sort((first, second) => first.name.localeCompare(second.name, 'en-GB'))
    const [skills, assignments] = await Promise.all([
      readSkillCatalogue(undefined, true), readSkillAssignments(apprentices.map(row => row.id), true),
    ])
    return { skills, assignments, apprentices }
  },
}
