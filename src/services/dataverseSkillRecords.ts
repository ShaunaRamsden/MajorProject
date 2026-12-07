import { Shaunar_apprenticeskillsshaunar_evidencestage as stages } from '../generated/models/Shaunar_apprenticeskillsModel'
import { Shaunar_skillsshaunar_skillkind as kinds } from '../generated/models/Shaunar_skillsModel'
import { Shaunar_apprenticeskillsService as Assignments } from '../generated/services/Shaunar_apprenticeskillsService'
import { Shaunar_skillsService as Catalogue } from '../generated/services/Shaunar_skillsService'
import { choice, dateOnly, guid, listDataverseRows, text } from './dataverseReads'
import type { CatalogueSkill, SkillAssignment } from './skillsAdministration'

const stageMap = { Planned: 'planned', Developing: 'developing', Evidenced: 'evidenced' } as const
const parent = '_shaunar_apprentice_value'
export const mapEvidenceStage = (value: number) => stageMap[choice(stages, value)]

export async function readSkillAssignments(apprenticeIds: readonly string[], administration = false) {
  const records: SkillAssignment[] = []
  const pairs = new Set<string>()
  const columns = ['shaunar_apprenticeskillid', parent, '_shaunar_skill_value', 'shaunar_evidencestage', 'shaunar_stageupdatedon']
  if (administration) columns.push('statecode', 'versionnumber')
  for (let offset = 0; offset < apprenticeIds.length; offset += 40) {
    const scope = new Set(apprenticeIds.slice(offset, offset + 40).map(guid))
    const filter = [...scope].map(id => `${parent} eq ${id}`).join(' or ')
    const rows = await listDataverseRows(Assignments.getAll, columns, filter)
    for (const row of rows) {
      const apprenticeId = guid(row[parent])
      if (!scope.has(apprenticeId)) throw new Error('Dataverse returned a skill assignment outside the requested apprentice scope.')
      const skillId = guid(row._shaunar_skill_value)
      const pair = `${apprenticeId}/${skillId}`
      if (pairs.has(pair)) throw new Error('Dataverse returned a duplicate apprentice skill assignment.')
      pairs.add(pair)
      records.push({ id: guid(row.shaunar_apprenticeskillid), apprenticeId, skillId,
        stage: mapEvidenceStage(row.shaunar_evidencestage), updatedOn: dateOnly(row.shaunar_stageupdatedon),
        ...(administration ? { active: row.statecode === 0, revision: row.versionnumber == null ? undefined : String(row.versionnumber) } : {}),
      })
    }
  }
  return records
}

export async function readSkillCatalogue(ids?: readonly string[], administration = false) {
  const columns = ['shaunar_skillid', 'shaunar_skillname', 'shaunar_skillkind', 'shaunar_cataloguereference', 'shaunar_description']
  if (administration) columns.push('statecode', 'versionnumber')
  async function read(scope?: ReadonlySet<string>): Promise<CatalogueSkill[]> {
    const filter = scope ? [...scope].map(id => `shaunar_skillid eq ${id}`).join(' or ') : undefined
    const rows = await listDataverseRows(Catalogue.getAll, columns, filter)
    return rows.map(row => {
      const id = guid(row.shaunar_skillid)
      if (scope && !scope.has(id)) throw new Error('Dataverse returned an unrequested catalogue skill.')
      return { id, name: text(row.shaunar_skillname), kind: choice(kinds, row.shaunar_skillkind),
        ...(row.shaunar_cataloguereference ? { reference: text(row.shaunar_cataloguereference) } : {}),
        ...(row.shaunar_description ? { description: row.shaunar_description } : {}),
        ...(administration ? { active: row.statecode === 0, revision: row.versionnumber == null ? undefined : String(row.versionnumber) } : {}),
      }
    })
  }
  if (!ids) return read()
  const skills: CatalogueSkill[] = []
  const unique = [...new Set(ids.map(guid))]
  for (let offset = 0; offset < unique.length; offset += 40) {
    skills.push(...await read(new Set(unique.slice(offset, offset + 40))))
  }
  if (skills.length !== new Set(skills.map(row => row.id)).size) throw new Error('Dataverse returned duplicate catalogue skills.')
  return skills
}

export async function readAssignedSkills(apprenticeIds: readonly string[]) {
  const assignments = await readSkillAssignments(apprenticeIds)
  const skills = await readSkillCatalogue(assignments.map(row => row.skillId))
  return { assignments, skills }
}
