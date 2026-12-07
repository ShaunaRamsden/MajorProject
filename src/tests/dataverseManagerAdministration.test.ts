import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dataverseManagerAdministration } from '../services/dataverseManagerAdministration'

const reads = vi.hoisted(() => ({
  managers: vi.fn(), apprentices: vi.fn(), academic: vi.fn(), milestones: vi.fn(),
  certifications: vi.fn(), skills: vi.fn(), reviews: vi.fn(), shares: vi.fn(),
}))
vi.mock('../generated/services/SystemusersService', () => ({ SystemusersService: { getAll: reads.managers } }))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({ Shaunar_apprenticesService: { getAll: reads.apprentices } }))
vi.mock('../generated/services/Shaunar_academicassessmentrecordsService', () => ({ Shaunar_academicassessmentrecordsService: { getAll: reads.academic } }))
vi.mock('../generated/services/Shaunar_apprenticemilestonesService', () => ({ Shaunar_apprenticemilestonesService: { getAll: reads.milestones } }))
vi.mock('../generated/services/Shaunar_certificationrecordsService', () => ({ Shaunar_certificationrecordsService: { getAll: reads.certifications } }))
vi.mock('../generated/services/Shaunar_apprenticeskillsService', () => ({ Shaunar_apprenticeskillsService: { getAll: reads.skills } }))
vi.mock('../generated/services/Shaunar_apprenticereviewsService', () => ({ Shaunar_apprenticereviewsService: { getAll: reads.reviews } }))
vi.mock('../services/dataverseRecordShares', () => ({ readDirectUserShares: reads.shares }))

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const profile = id(1)
const other = id(2)
const manager = id(3)
const anotherManager = id(4)
const dependent = id(5)
const page = (data: unknown[]) => ({ success: true, data })
const person = {
  systemuserid: manager, fullname: 'Fictional Manager', isdisabled: false, islicensed: true,
  accessmode: 0, applicationid: null, azureactivedirectoryobjectid: id(11),
}
const apprentice = {
  shaunar_apprenticeid: profile, shaunar_fullname: 'Fictional Apprentice', shaunar_apprenticereference: 'TEST-01',
  shaunar_programme: 'Software Engineering', statecode: 0,
}
const read = { id: manager, rights: ['ReadAccess'] }

describe('Dataverse manager assignment reads', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    for (const read of [reads.academic, reads.milestones, reads.certifications, reads.skills, reads.reviews]) {
      read.mockResolvedValue(page([]))
    }
    reads.managers.mockResolvedValue(page([person, { ...person, systemuserid: anotherManager, fullname: 'Other Manager' }]))
    reads.apprentices.mockResolvedValue(page([apprentice, { ...apprentice, shaunar_apprenticeid: other }]))
    reads.academic.mockResolvedValue(page([{ _shaunar_apprentice_value: profile, shaunar_academicassessmentrecordid: dependent }]))
    reads.shares.mockImplementation((_entitySet: string, rowId: string) => Promise.resolve(rowId === other ? [] : [read]))
  })

  it('uses direct role membership and checks both profile and dependent record shares', async () => {
    await expect(dataverseManagerAdministration.load()).resolves.toMatchObject({
      managers: [{ id: manager, eligible: true }, { id: anotherManager, eligible: true }],
      apprentices: [{ id: profile, managerIds: [manager], state: 'assigned' }, { id: other, state: 'unassigned' }],
    })
    expect(reads.managers).toHaveBeenCalledWith(expect.objectContaining({
      filter: "systemuserroles_association/any(role:role/name eq 'APSI Manager')",
    }))
    expect(reads.shares).toHaveBeenCalledWith('shaunar_academicassessmentrecords', dependent)
    expect(reads.shares).toHaveBeenCalledWith('shaunar_apprentices', profile)
    expect(dataverseManagerAdministration.change).toBeUndefined()
  })

  it.each([
    [[]],
    [[read, { id: anotherManager, rights: ['ReadAccess'] }]],
    [[{ id: manager, rights: ['ReadAccess', 'WriteAccess'] }]],
  ])('flags inconsistent or excessive access without silently choosing a manager', async (childShares) => {
    reads.shares.mockImplementation((_entitySet: string, rowId: string) =>
      Promise.resolve(rowId === dependent ? childShares : rowId === profile ? [read] : []))
    const directory = await dataverseManagerAdministration.load()
    expect(directory.apprentices[0]?.state).toBe('review')
  })

  it('flags a disabled role member and propagates a failed access audit', async () => {
    reads.managers.mockResolvedValue(page([{ ...person, isdisabled: true }]))
    await expect(dataverseManagerAdministration.load()).resolves.toMatchObject({
      managers: [{ eligible: false }], apprentices: [{ state: 'review' }, { state: 'unassigned' }],
    })
    reads.shares.mockRejectedValue({ status: 403 })
    await expect(dataverseManagerAdministration.load()).rejects.toMatchObject({ status: 403 })
  })
})
