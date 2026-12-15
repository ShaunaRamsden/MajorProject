import { getContext } from '@microsoft/power-apps/app'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RetrieveUserPrivilegesService } from '../generated/services/RetrieveUserPrivilegesService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { WhoAmIService } from '../generated/services/WhoAmIService'
import { dataverseWorkspaceService } from '../services/dataverseWorkspaceService'
import type { Shaunar_apprentices } from '../generated/models/Shaunar_apprenticesModel'

const assignment = vi.hoisted(() => ({ configured: false, read: vi.fn() }))
vi.mock('../services/dataverseAssignmentOperation', () => ({
  get hasAssignmentBinding() { return assignment.configured },
  readAssignmentScope: assignment.read,
}))
vi.mock('@microsoft/power-apps/app', () => ({ getContext: vi.fn() }))
vi.mock('../generated/services/RetrieveUserPrivilegesService', () => ({
  RetrieveUserPrivilegesService: { RetrieveUserPrivileges: vi.fn() },
}))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({
  Shaunar_apprenticesService: { getAll: vi.fn() },
}))
vi.mock('../generated/services/WhoAmIService', () => ({
  WhoAmIService: { WhoAmI: vi.fn() },
}))

const caller = '00000000-0000-4000-8000-000000000001'
const owner = '00000000-0000-4000-8000-000000000002'
const id = '00000000-0000-4000-8000-000000000003'
const profile = {
  shaunar_apprenticeid: id, shaunar_fullname: 'Example Apprentice',
  shaunar_programme: 'Software Engineering', _shaunar_dataverseuser_value: owner,
} as Shaunar_apprentices

describe('Dataverse workspace service', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    assignment.configured = false
    vi.mocked(getContext).mockResolvedValue({
      user: { fullName: 'Example Manager', systemUserId: caller },
    } as Awaited<ReturnType<typeof getContext>>)
    vi.mocked(Apprentices.getAll).mockResolvedValue({ success: true, data: [profile] })
    vi.mocked(WhoAmIService.WhoAmI).mockResolvedValue({ success: true, data: { UserId: caller } })
    vi.mocked(RetrieveUserPrivilegesService.RetrieveUserPrivileges)
      .mockResolvedValue({ success: true, data: { RolePrivileges: [] } })
  })

  it('uses other readable profiles for scoped manager access without requiring a personal profile', async () => {
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({
      kind: 'ready', identity: { fullName: 'Example Manager', firstName: 'Example' },
      manager: expect.any(Function), personal: undefined, administrator: undefined,
    })
    expect(RetrieveUserPrivilegesService.RetrieveUserPrivileges).toHaveBeenCalledWith(caller)
  })

  it('refreshes managed scope for direct drill-through even when the native profile grant remains', async () => {
    assignment.configured = true
    assignment.read.mockResolvedValueOnce({ success: true, data: { Assignments: JSON.stringify([
      { apprenticeId: id, managerId: caller, state: 'assigned' },
    ]) } }).mockResolvedValueOnce({ success: true, data: { Assignments: '[]' } })
    const workspace = await dataverseWorkspaceService.getWorkspace()
    expect(workspace.kind).toBe('ready')
    if (workspace.kind !== 'ready') throw new Error('Expected a manager workspace.')
    await expect(workspace.managerProfile?.(id)).rejects.toMatchObject({ kind: 'denied' })
    expect(assignment.read).toHaveBeenCalledTimes(2)
  })

  it('denies manager navigation when the managed reader fails after consolidation', async () => {
    assignment.configured = true
    assignment.read.mockResolvedValue({ success: false, error: { status: 403 } })
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toEqual({ kind: 'denied' })
  })

  it('recognises administrative capability and an empty cohort from live privilege depths', async () => {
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
      kind: 'ready', personal: undefined, manager: undefined, administrator: expect.any(Function),
    })
  })

  it('enables academic editing only with the required effective Dataverse privileges', async () => {
    const privileges = ['Write', 'Share', 'Assign'].map(
      (operation) => ({ PrivilegeName: `prv${operation}shaunar_Apprentice`, Depth: 'Global' }),
    )
    privileges.push({ PrivilegeName: 'prvReadshaunar_AcademicAssessmentRecord', Depth: 'Global' })
    vi.mocked(RetrieveUserPrivilegesService.RetrieveUserPrivileges)
      .mockResolvedValue({ success: true, data: { RolePrivileges: privileges } })
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({
      kind: 'ready', academic: { get: expect.any(Function), update: undefined },
    })
    privileges.push({ PrivilegeName: 'prvWriteshaunar_AcademicAssessmentRecord', Depth: 'Global' })
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({
      kind: 'ready', academic: { get: expect.any(Function), update: expect.any(Function) },
    })
  })

  it('allows personal and manager navigation when the caller can read both own and other records', async () => {
    vi.mocked(Apprentices.getAll).mockResolvedValue({
      success: true,
      data: [profile, { ...profile, shaunar_apprenticeid: owner, _shaunar_dataverseuser_value: caller }],
    })
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({
      kind: 'ready', personal: { getCurrentProgress: expect.any(Function) }, manager: expect.any(Function),
    })
  })

  it('requires both administrator capability and the native certification read privilege for the directory', async () => {
    const privileges = [{ PrivilegeName: 'prvReadshaunar_CertificationRecord', Depth: 'Basic' }]
    vi.mocked(RetrieveUserPrivilegesService.RetrieveUserPrivileges)
      .mockResolvedValue({ success: true, data: { RolePrivileges: privileges } })
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({ kind: 'ready', certifications: undefined })
    privileges.push(...['Write', 'Share', 'Assign'].map(
      operation => ({ PrivilegeName: `prv${operation}shaunar_Apprentice`, Depth: 'Global' }),
    ))
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({
      kind: 'ready', certifications: { list: expect.any(Function) },
    })
  })

  it('reports a retryable privilege lookup failure before granting access', async () => {
    vi.mocked(RetrieveUserPrivilegesService.RetrieveUserPrivileges).mockRejectedValue(new Error('lookup failed'))
    await expect(dataverseWorkspaceService.getWorkspace()).rejects.toThrow('lookup failed')
  })

  it('denies a mismatch between the Dataverse caller and the host System User', async () => {
    vi.mocked(WhoAmIService.WhoAmI).mockResolvedValue({ success: true, data: { UserId: owner } })
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toEqual({ kind: 'denied' })
    expect(Apprentices.getAll).not.toHaveBeenCalled()
  })

  it('denies an absent host identity before making Dataverse requests', async () => {
    vi.mocked(getContext).mockResolvedValue({ user: {} } as Awaited<ReturnType<typeof getContext>>)
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toEqual({ kind: 'denied' })
    expect(WhoAmIService.WhoAmI).not.toHaveBeenCalled()
  })

  it('uses the verified Dataverse caller when the host omits the optional System User ID', async () => {
    vi.mocked(getContext).mockResolvedValue({
      user: { fullName: 'Example Manager', objectId: owner },
    } as Awaited<ReturnType<typeof getContext>>)
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toMatchObject({ kind: 'ready' })
    expect(RetrieveUserPrivilegesService.RetrieveUserPrivileges).toHaveBeenCalledWith(caller)
  })

  it('denies a caller who has no accessible APSI workspace', async () => {
    vi.mocked(Apprentices.getAll).mockResolvedValue({ success: true, data: [] })
    await expect(dataverseWorkspaceService.getWorkspace()).resolves.toEqual({ kind: 'denied' })
  })
})
