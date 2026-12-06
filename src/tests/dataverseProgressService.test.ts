import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dataverseProgressService } from '../services/dataverseProgressService'
import { summariseProgress } from '../utils/progress'

const reads = vi.hoisted(() => ({
  context: vi.fn(), apprentice: vi.fn(), academic: vi.fn(), milestones: vi.fn(),
  certifications: vi.fn(), assignments: vi.fn(), skills: vi.fn(), reviews: vi.fn(),
}))
vi.mock('@microsoft/power-apps/app', () => ({ getContext: reads.context }))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({ Shaunar_apprenticesService: { getAll: reads.apprentice } }))
vi.mock('../generated/services/Shaunar_academicassessmentrecordsService', () => ({ Shaunar_academicassessmentrecordsService: { getAll: reads.academic } }))
vi.mock('../generated/services/Shaunar_apprenticemilestonesService', () => ({ Shaunar_apprenticemilestonesService: { getAll: reads.milestones } }))
vi.mock('../generated/services/Shaunar_certificationrecordsService', () => ({ Shaunar_certificationrecordsService: { getAll: reads.certifications } }))
vi.mock('../generated/services/Shaunar_apprenticeskillsService', () => ({ Shaunar_apprenticeskillsService: { getAll: reads.assignments } }))
vi.mock('../generated/services/Shaunar_skillsService', () => ({ Shaunar_skillsService: { getAll: reads.skills } }))
vi.mock('../generated/services/Shaunar_apprenticereviewsService', () => ({ Shaunar_apprenticereviewsService: { getAll: reads.reviews } }))

// These identifiers only exist inside simulated SDK responses.
const id = (suffix: number) => `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`
const userId = id(1)
const apprentice = id(2)
const skill = id(3)
const parent = { _shaunar_apprentice_value: apprentice }
const page = <T>(data: T[], skipToken?: string) => ({ success: true, data, skipToken })

beforeEach(() => {
  vi.resetAllMocks()
  for (const read of Object.values(reads)) read.mockResolvedValue(page([]))
  reads.context.mockResolvedValue({ user: { systemUserId: userId } })
  reads.apprentice.mockResolvedValue(page([{
    shaunar_apprenticeid: apprentice, _shaunar_dataverseuser_value: userId, shaunar_fullname: 'Test Apprentice',
    shaunar_preferredname: 'Test', shaunar_programme: 'Test Programme', shaunar_level: 6,
  }]))
})

describe('Dataverse progress reader', () => {
  it('resolves the host user and maps all tables through the existing dashboard calculations', async () => {
    const assessment = { ...parent, shaunar_module: 'Module', shaunar_assessment: 'Assessment', shaunar_markedon: '2026-11-01T00:00:00Z' }
    reads.academic
      .mockResolvedValueOnce(page([{ ...assessment, shaunar_academicassessmentrecordid: id(4), shaunar_mark: 0 }], 'page-2'))
      .mockResolvedValueOnce(page([{ ...assessment, shaunar_academicassessmentrecordid: id(5), shaunar_mark: 76 }]))
    reads.milestones.mockResolvedValue(page([
      { ...parent, shaunar_apprenticemilestoneid: id(6), shaunar_title: 'Overdue', shaunar_category: 587780000, shaunar_dueon: '2026-12-05' },
      { ...parent, shaunar_apprenticemilestoneid: id(7), shaunar_title: 'Upcoming', shaunar_category: 587780001, shaunar_dueon: '2026-12-12' },
    ]))
    reads.certifications.mockResolvedValue(page([{
      ...parent, shaunar_certificationrecordid: id(8), shaunar_certificationname: 'Certificate',
      shaunar_provider: 'Test provider', shaunar_certificationstatus: 587780002,
    }]))
    reads.assignments.mockResolvedValue(page([{
      ...parent, shaunar_apprenticeskillid: id(9), _shaunar_skill_value: skill,
      shaunar_evidencestage: 587780002, shaunar_stageupdatedon: '2026-11-05',
    }]))
    reads.skills.mockResolvedValue(page([{ shaunar_skillid: skill, shaunar_skillname: 'Test skill', shaunar_skillkind: 587780000 }]))
    reads.reviews.mockResolvedValue(page([{
      ...parent, shaunar_apprenticereviewid: id(10), shaunar_title: 'Review', shaunar_reviewerdisplayname: 'Test Reviewer',
      shaunar_scheduledon: '2026-12-15', shaunar_reviewstatus: 587780000,
    }]))

    const result = await dataverseProgressService.getCurrentProgress()
    expect(reads.apprentice).toHaveBeenCalledWith(expect.objectContaining({ filter: `_shaunar_dataverseuser_value eq ${userId}` }))
    expect(reads.academic).toHaveBeenNthCalledWith(2, expect.objectContaining({ filter: `_shaunar_apprentice_value eq ${apprentice}`, skipToken: 'page-2' }))
    expect(reads.skills).toHaveBeenCalledWith(expect.objectContaining({ filter: `shaunar_skillid eq ${skill}` }))
    if (result.kind !== 'ready') throw new Error('Expected loaded progress')
    expect(result.progress.academicRecords[0]).toMatchObject({ mark: 0, markedOn: '2026-11-01' })
    expect(result.progress.skills).toEqual([{ id: skill, name: 'Test skill', kind: 'Knowledge' }])
    expect(summariseProgress(result.progress, '2026-12-06')).toMatchObject({
      average: 38, overdue: 1, due: 1, achieved: 1, evidenced: 1, upcomingReviews: [{ id: id(10) }],
    })
  })

  it('denies a user without a trusted Dataverse identity before querying', async () => {
    reads.context.mockResolvedValue({ user: { objectId: userId } })
    await expect(dataverseProgressService.getCurrentProgress()).resolves.toEqual({ kind: 'denied' })
    expect(reads.apprentice).not.toHaveBeenCalled()
  })

  it('returns empty for a visible zero-match profile lookup', async () => {
    reads.apprentice.mockResolvedValue(page([]))
    await expect(dataverseProgressService.getCurrentProgress()).resolves.toEqual({ kind: 'empty' })
    expect(reads.academic).not.toHaveBeenCalled()
  })

  it('rejects a child row scoped to a different apprentice', async () => {
    reads.academic.mockResolvedValue(page([{ _shaunar_apprentice_value: id(20), shaunar_academicassessmentrecordid: id(21) }]))
    await expect(dataverseProgressService.getCurrentProgress()).rejects.toThrow('another profile')
  })

  it('keeps explicit permission errors separate from retryable errors', async () => {
    reads.academic.mockResolvedValueOnce({ success: false, error: { status: 403 } })
    await expect(dataverseProgressService.getCurrentProgress()).resolves.toEqual({ kind: 'denied' })
    reads.academic.mockRejectedValueOnce(new Error('Network unavailable'))
    await expect(dataverseProgressService.getCurrentProgress()).rejects.toThrow('Network unavailable')
  })

  it('rejects a repeated continuation instead of calculating from partial data', async () => {
    reads.academic.mockResolvedValue(page([], 'same-token'))
    await expect(dataverseProgressService.getCurrentProgress()).rejects.toThrow('repeated a continuation')
  })
})
