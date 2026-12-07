import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readCohort } from '../services/dataverseCohort'

const reads = vi.hoisted(() => ({
  marks: vi.fn(), milestones: vi.fn(), certifications: vi.fn(), skills: vi.fn(), shares: vi.fn(), users: vi.fn(),
}))
vi.mock('../generated/services/Shaunar_academicassessmentrecordsService', () => ({
  Shaunar_academicassessmentrecordsService: { getAll: reads.marks },
}))
vi.mock('../generated/services/Shaunar_apprenticemilestonesService', () => ({
  Shaunar_apprenticemilestonesService: { getAll: reads.milestones },
}))
vi.mock('../generated/services/Shaunar_certificationrecordsService', () => ({
  Shaunar_certificationrecordsService: { getAll: reads.certifications },
}))
vi.mock('../generated/services/Shaunar_apprenticeskillsService', () => ({
  Shaunar_apprenticeskillsService: { getAll: reads.skills },
}))
vi.mock('../generated/services/RetrieveSharedPrincipalsAndAccessService', () => ({
  RetrieveSharedPrincipalsAndAccessService: { RetrieveSharedPrincipalsAndAccess: reads.shares },
}))
vi.mock('../generated/services/SystemusersService', () => ({
  SystemusersService: { getAll: reads.users },
}))

const id = '00000000-0000-4000-8000-000000000001'
const manager = '00000000-0000-4000-8000-000000000002'
const second = '00000000-0000-4000-8000-000000000003'
const unmatched = '00000000-0000-4000-8000-000000000004'
const profile = { id, name: 'Example Apprentice', programme: 'Software Engineering' }
const parent = { _shaunar_apprentice_value: id }
const page = <T>(data: T[], skipToken?: string) => ({ success: true, data, skipToken })

describe('Dataverse cohort overview', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-06T12:00:00Z'))
    reads.marks.mockResolvedValue(page([]))
    reads.milestones.mockResolvedValue(page([]))
    reads.certifications.mockResolvedValue(page([]))
    reads.skills.mockResolvedValue(page([]))
  })
  afterEach(() => vi.useRealTimers())

  it('uses paginated authorised records, weighted only by assessment count, and the existing 14-day rules', async () => {
    reads.marks.mockResolvedValueOnce(page([{ ...parent, shaunar_mark: 0 }, { ...parent, shaunar_mark: 100 }], 'next'))
      .mockResolvedValueOnce(page([{ _shaunar_apprentice_value: second, shaunar_mark: 100 }, { ...parent, shaunar_mark: null }]))
    reads.milestones.mockResolvedValue(page([
      { ...parent, shaunar_dueon: '2026-12-05' },
      { ...parent, shaunar_dueon: '2026-12-19' },
      { ...parent, shaunar_dueon: '2026-12-20' },
      { ...parent, shaunar_dueon: '2026-12-04', shaunar_completedon: '2026-12-05' },
    ]))
    reads.certifications.mockResolvedValue(page([{ ...parent, shaunar_certificationstatus: 587780002 }]))
    reads.skills.mockResolvedValue(page([{ ...parent, shaunar_evidencestage: 587780002 }, { ...parent, shaunar_evidencestage: 587780001 }]))

    await expect(readCohort([profile, { ...profile, id: second }], false)).resolves.toMatchObject({
      assessments: 3, average: 67, assignmentsUnavailable: false,
      apprentices: [
        { id, average: 50, upcoming: 1, overdue: 1, achieved: 1, certifications: 1, evidenced: 1, skills: 2 },
        { id: second, average: 100, upcoming: 0, overdue: 0 },
      ],
    })
    expect(reads.marks).toHaveBeenNthCalledWith(2, expect.objectContaining({ skipToken: 'next' }))
    expect(reads.shares).not.toHaveBeenCalled()
  })

  it('resolves direct Read shares against the enabled APSI Manager role', async () => {
    reads.shares.mockResolvedValue({ success: true, data: { PrincipalAccesses: [manager, unmatched].map((ownerid) => ({
      Principal: { '@odata.type': '#Microsoft.Dynamics.CRM.systemuser', ownerid }, AccessMask: 'ReadAccess',
    })) } })
    reads.users.mockResolvedValue(page([
      { systemuserid: manager, fullname: 'Example Manager', isdisabled: false, systemuserroles_association: [{ name: 'APSI Manager' }] },
      { systemuserid: unmatched, fullname: 'Other Sharer', isdisabled: false, systemuserroles_association: [{ name: 'Basic User' }] },
    ]))
    await expect(readCohort([profile], true)).resolves.toMatchObject({
      assignmentsUnavailable: false, apprentices: [{ managers: ['Example Manager'] }],
    })
    expect(String(reads.shares.mock.calls[0]?.[0])).toBe(JSON.stringify({ '@odata.id': `shaunar_apprentices(${id})` }))
    expect(reads.users).toHaveBeenCalledWith(expect.objectContaining({
      expand: ['systemuserroles_association($select=name)'],
    }))
  })

  it('reports certification progress and expiry by authorised apprentice', async () => {
    reads.certifications.mockResolvedValue(page([
      { ...parent, shaunar_certificationstatus: 587780000 },
      { ...parent, shaunar_certificationstatus: 587780002, shaunar_expirydate: '2026-12-05' },
      { _shaunar_apprentice_value: second, shaunar_certificationstatus: 587780002, shaunar_expirydate: '2027-01-05T00:00:00Z' },
    ]))
    await expect(readCohort([profile, { ...profile, id: second }], false)).resolves.toMatchObject({
      apprentices: [
        { id, achieved: 1, certifications: 2, certificationSummary: { planned: 1, expired: 1, expiring: 0, rate: 50 } },
        { id: second, achieved: 1, certifications: 1, certificationSummary: { planned: 0, expired: 0, expiring: 1, rate: 100 } },
      ],
    })
    await expect(readCohort([profile], false)).rejects.toThrow('outside the cohort')
  })

  it('reports optional share lookup failures without replacing verified metrics', async () => {
    reads.shares.mockRejectedValue(new Error('Share lookup failed'))
    await expect(readCohort([profile], true)).resolves.toMatchObject({
      assignmentsUnavailable: true, apprentices: [{ id, average: null, managers: undefined }],
    })
  })

  it('rejects mismatched or failed reads instead of computing partial totals', async () => {
    reads.marks.mockResolvedValueOnce(page([{ _shaunar_apprentice_value: second, shaunar_mark: 50 }]))
    await expect(readCohort([profile], false)).rejects.toThrow('outside the cohort')
    reads.marks.mockResolvedValueOnce({ success: false, error: new Error('Read failed') })
    await expect(readCohort([profile], false)).rejects.toThrow('Read failed')
  })
})
