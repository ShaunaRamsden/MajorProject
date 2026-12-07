import { beforeEach, expect, it, vi } from 'vitest'
import { dataverseMilestoneAdministration } from '../services/dataverseMilestoneAdministration'

const ids = {
  parent: '00000000-0000-4000-8000-000000000001',
  child: '00000000-0000-4000-8000-000000000002',
}
const sdk = vi.hoisted(() => ({ parents: vi.fn(), rows: vi.fn() }))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({ Shaunar_apprenticesService: { getAll: sdk.parents } }))
vi.mock('../generated/services/Shaunar_apprenticemilestonesService', () => ({ Shaunar_apprenticemilestonesService: { getAll: sdk.rows } }))
const row = { shaunar_apprenticemilestoneid: ids.child, _shaunar_apprentice_value: ids.parent,
  shaunar_title: 'Fictional milestone', shaunar_description: 'Local example', shaunar_category: 587780000, shaunar_dueon: '2024-02-29T00:00:00Z',
  statecode: 0, versionnumber: 4 }

beforeEach(() => {
  vi.resetAllMocks()
  sdk.parents.mockResolvedValue({ success: true, data: [{ shaunar_apprenticeid: ids.parent, shaunar_fullname: 'Fictional learner' }] })
})

it('maps paginated authorised data, category, description and Date Only values', async () => {
  sdk.rows.mockResolvedValueOnce({ success: true, data: [], skipToken: 'next' })
    .mockResolvedValueOnce({ success: true, data: [row] })
  await expect(dataverseMilestoneAdministration.list()).resolves.toMatchObject({
    records: [{ id: ids.child, category: 'Academic', description: 'Local example', dueOn: '2024-02-29', completedOn: null, revision: '4' }],
  })
  expect(sdk.rows).toHaveBeenNthCalledWith(2, expect.objectContaining({
    filter: `_shaunar_apprentice_value eq ${ids.parent}`, skipToken: 'next',
  }))
  expect(dataverseMilestoneAdministration).not.toHaveProperty('provisioning')
})

it('fails closed on mismatched parents and surfaces native read denial', async () => {
  sdk.rows.mockResolvedValueOnce({ success: true, data: [{ ...row, _shaunar_apprentice_value: ids.child }] })
    .mockResolvedValueOnce({ success: false, error: { status: 403 } })
  await expect(dataverseMilestoneAdministration.list()).rejects.toThrow('outside the permitted apprentice scope')
  await expect(dataverseMilestoneAdministration.list()).rejects.toEqual({ status: 403 })
})
