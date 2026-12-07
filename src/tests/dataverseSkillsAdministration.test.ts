import { beforeEach, expect, it, vi } from 'vitest'
import { dataverseSkillsAdministration as administration } from '../services/dataverseSkillsAdministration'
import { readAssignedSkills, readSkillAssignments } from '../services/dataverseSkillRecords'

const reads = vi.hoisted(() => ({ profiles: vi.fn(), skills: vi.fn(), assignments: vi.fn() }))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({ Shaunar_apprenticesService: { getAll: reads.profiles } }))
vi.mock('../generated/services/Shaunar_skillsService', () => ({ Shaunar_skillsService: { getAll: reads.skills } }))
vi.mock('../generated/services/Shaunar_apprenticeskillsService', () => ({ Shaunar_apprenticeskillsService: { getAll: reads.assignments } }))

const id = (number: number) => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`
const page = (data: object[], skipToken?: string) => ({ success: true, data, skipToken })
const skill = { shaunar_skillid: id(2), shaunar_skillname: 'Fictional skill', shaunar_cataloguereference: 'DEMO-01',
  shaunar_skillkind: 587780001, shaunar_description: 'Fictional catalogue wording.', statecode: 0, versionnumber: 21 }
const assignment = { shaunar_apprenticeskillid: id(3), _shaunar_apprentice_value: id(1), _shaunar_skill_value: id(2),
  shaunar_evidencestage: 587780001, shaunar_stageupdatedon: '2028-02-29T00:00:00Z', statecode: 0, versionnumber: 22 }

beforeEach(() => {
  vi.resetAllMocks()
  reads.profiles.mockResolvedValue(page([{ shaunar_apprenticeid: id(1), shaunar_fullname: 'Fictional Learner' }]))
  reads.assignments.mockResolvedValue(page([assignment]))
  reads.skills.mockResolvedValue(page([skill]))
})

it('maps only supported fields, follows continuation and leaves production writes unavailable', async () => {
  reads.skills.mockResolvedValueOnce(page([skill], 'next')).mockResolvedValueOnce(page([{ ...skill, shaunar_skillid: id(4) }]))
  const snapshot = await administration.list()
  expect(snapshot.skills).toMatchObject([
    { id: id(2), reference: 'DEMO-01', description: 'Fictional catalogue wording.', kind: 'Skill', active: true, revision: '21' },
    { id: id(4) },
  ])
  expect(snapshot.assignments).toMatchObject([{ apprenticeId: id(1), skillId: id(2), stage: 'developing', updatedOn: '2028-02-29', revision: '22' }])
  expect(reads.skills).toHaveBeenLastCalledWith(expect.objectContaining({ skipToken: 'next' }))
  expect(administration.provisioning).toBeUndefined()
})

it('keeps assigned records visible if a catalogue entry is absent and limits catalogue reads to referenced IDs', async () => {
  reads.skills.mockResolvedValueOnce(page([]))
  const data = await readAssignedSkills([id(1)])
  expect(data.skills).toEqual([])
  expect(data.assignments).toHaveLength(1)
  expect(reads.skills).toHaveBeenCalledWith(expect.objectContaining({ filter: `shaunar_skillid eq ${id(2)}` }))
})

it('rejects out-of-scope, duplicate and permission-denied responses', async () => {
  reads.assignments.mockResolvedValueOnce(page([{ ...assignment, _shaunar_apprentice_value: id(9) }]))
    .mockResolvedValueOnce(page([assignment, { ...assignment, shaunar_apprenticeskillid: id(7) }]))
    .mockResolvedValueOnce({ success: false, error: { status: 403 } })
  await expect(readSkillAssignments([id(1)])).rejects.toThrow('outside the requested apprentice scope')
  await expect(readSkillAssignments([id(1)])).rejects.toThrow('duplicate apprentice skill assignment')
  await expect(readSkillAssignments([id(1)])).rejects.toEqual({ status: 403 })
})
