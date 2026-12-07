import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readManagerProgress } from '../services/dataverseManagerProgress'

const sdk = vi.hoisted(() => ({ get: vi.fn(), progress: vi.fn() }))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({ Shaunar_apprenticesService: { get: sdk.get } }))
vi.mock('../services/dataverseProgressService', () => ({ readProgress: sdk.progress }))

const profile = '00000000-0000-4000-8000-000000000001'
const caller = '00000000-0000-4000-8000-000000000002'
const owner = '00000000-0000-4000-8000-000000000003'

describe('manager apprentice drill-down data boundary', () => {
  beforeEach(() => vi.resetAllMocks())

  it('rejects an apprentice outside the workspace before making reads', async () => {
    await expect(readManagerProgress(profile, new Set(), caller)).rejects.toMatchObject({ kind: 'denied' })
    expect(sdk.get).not.toHaveBeenCalled()
  })

  it.each([403, 404])('does not fetch related records after a revoked or unavailable parent (%s)', async (status) => {
    sdk.get.mockResolvedValue({ success: false, error: { status } })
    await expect(readManagerProgress(profile, new Set([profile]), caller)).rejects.toMatchObject({ kind: 'denied' })
    expect(sdk.progress).not.toHaveBeenCalled()
  })

  it('reuses the scoped progress reader after checking the live parent', async () => {
    sdk.get.mockResolvedValue({ success: true, data: {
      shaunar_apprenticeid: profile, _shaunar_dataverseuser_value: owner,
      shaunar_fullname: 'Fictional Apprentice', shaunar_preferredname: 'Apprentice',
      shaunar_programme: 'Software', shaunar_level: 6,
    } })
    const detail = { apprentice: { id: profile } }
    sdk.progress.mockResolvedValue(detail)
    await expect(readManagerProgress(profile, new Set([profile]), caller)).resolves.toBe(detail)
    expect(sdk.progress).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: profile }))
  })
})
