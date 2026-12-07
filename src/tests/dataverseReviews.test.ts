import { beforeEach, expect, it, vi } from 'vitest'
import { createReviewReader, readReviewRecords } from '../services/dataverseReviews'

const reads = vi.hoisted(() => ({ reviews: vi.fn() }))
vi.mock('../generated/services/Shaunar_apprenticereviewsService', () => ({ Shaunar_apprenticereviewsService: { getAll: reads.reviews } }))
const id = (digit: number) => `00000000-0000-0000-0000-00000000000${digit}`
const row = {
  shaunar_apprenticereviewid: id(3), _shaunar_apprentice_value: id(1), shaunar_title: 'Fictional review',
  shaunar_reviewerdisplayname: 'Fictional Manager', shaunar_reviewstatus: 587780001, shaunar_reviewoutcome: 587780000,
  shaunar_scheduledon: '2026-12-07T00:00:00Z', shaunar_nextreviewdate: '2027-02-02', statecode: 0, versionnumber: 123,
}

beforeEach(() => vi.resetAllMocks())

it('reads authorised pages and maps the verified outcomes and Date Only fields without inventing completion', async () => {
  reads.reviews.mockResolvedValueOnce({ success: true, data: [row], skipToken: 'next' })
    .mockResolvedValueOnce({ success: true, data: [{ ...row, shaunar_apprenticereviewid: id(4), shaunar_scheduledon: null, shaunar_reviewoutcome: null }] })
  expect(await readReviewRecords([id(1)], true)).toMatchObject([
    { scheduledOn: '2026-12-07', nextReviewOn: '2027-02-02', status: 'complete', completedOn: null, outcome: 'follow-up', active: true, revision: '123' },
    { scheduledOn: null, outcome: null },
  ])
  expect(reads.reviews).toHaveBeenLastCalledWith(expect.objectContaining({ filter: `_shaunar_apprentice_value eq ${id(1)}`, skipToken: 'next' }))
})

it('rejects unrelated profile drill-downs and rows outside the authorised query', async () => {
  const service = createReviewReader(async () => [{ id: id(1), name: 'Fictional learner' }], vi.fn(), false)
  await expect(service.list(id(2))).rejects.toThrow('outside the review workspace')
  await expect(service.readProgress(id(2))).rejects.toThrow('outside the review workspace')
  expect(service.provisioning).toBeUndefined()
  expect(reads.reviews).not.toHaveBeenCalled()
  reads.reviews.mockResolvedValueOnce({ success: true, data: [{ ...row, _shaunar_apprentice_value: id(2) }] })
  await expect(service.list()).rejects.toThrow('outside the requested apprentice scope')
})
