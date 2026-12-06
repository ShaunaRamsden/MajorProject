import { getContext } from '@microsoft/power-apps/app'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RetrieveUserPrivilegesService } from '../generated/services/RetrieveUserPrivilegesService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { dataverseWorkspaceService } from '../services/dataverseWorkspaceService'
import type { Shaunar_apprentices } from '../generated/models/Shaunar_apprenticesModel'

vi.mock('@microsoft/power-apps/app', () => ({ getContext: vi.fn() }))
vi.mock('../generated/services/RetrieveUserPrivilegesService', () => ({
  RetrieveUserPrivilegesService: { RetrieveUserPrivileges: vi.fn() },
}))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({
  Shaunar_apprenticesService: { getAll: vi.fn() },
}))

const caller = '00000000-0000-4000-8000-000000000001'
const owner = '00000000-0000-4000-8000-000000000002'
const id = '00000000-0000-4000-8000-000000000003'
const profile = {
  shaunar_apprenticeid: id,
  shaunar_fullname: 'Example Apprentice',
  shaunar_programme: 'Software Engineering',
  _shaunar_dataverseuser_value: owner,
} as Shaunar_apprentices

describe('Dataverse workspace service', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getContext).mockResolvedValue({ user: { systemUserId: caller } } as Awaited<ReturnType<typeof getContext>>)
    vi.mocked(Apprentices.getAll).mockResolvedValue({ success: true, data: [profile] })
    vi.mocked(RetrieveUserPrivilegesService.RetrieveUserPrivileges)
      .mockResolvedValue({ success: true, data: { RolePrivileges: [] } })
  })

  it('lists other profiles visible to the signed-in caller without resolving an apprentice profile', async () => {
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toEqual({
      kind: 'ready', canAdminister: false, adminCheckFailed: false,
      apprentices: [{ id, name: 'Example Apprentice', programme: 'Software Engineering' }],
    })
    expect(Apprentices.getAll).toHaveBeenCalledWith(expect.objectContaining({
      filter: `_shaunar_dataverseuser_value ne ${caller}`,
    }))
    expect(RetrieveUserPrivilegesService.RetrieveUserPrivileges).toHaveBeenCalledWith(caller)
  })

  it('recognises administration from effective organisation-level APSI privileges', async () => {
    vi.mocked(Apprentices.getAll).mockResolvedValue({ success: true, data: [] })
    vi.mocked(RetrieveUserPrivilegesService.RetrieveUserPrivileges).mockResolvedValue({
      success: true,
      data: {
        RolePrivileges: ['Write', 'Share', 'Assign'].map(
          (operation) => ({ PrivilegeName: `prv${operation}shaunar_Apprentice`, Depth: 'Global' }),
        ),
      },
    })
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({
      kind: 'ready', apprentices: [], canAdminister: true, adminCheckFailed: false,
    })
  })

  it('keeps administration closed if the privilege response is unavailable', async () => {
    vi.mocked(RetrieveUserPrivilegesService.RetrieveUserPrivileges).mockRejectedValue(new Error('lookup failed'))
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({
      kind: 'ready', canAdminister: false, adminCheckFailed: true,
    })
  })

  it('requires a trusted Dataverse caller before asking for any profile or privileges', async () => {
    vi.mocked(getContext).mockResolvedValue({ user: {} } as Awaited<ReturnType<typeof getContext>>)
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toEqual({ kind: 'denied' })
    expect(Apprentices.getAll).not.toHaveBeenCalled()
    expect(RetrieveUserPrivilegesService.RetrieveUserPrivileges).not.toHaveBeenCalled()
  })
})
