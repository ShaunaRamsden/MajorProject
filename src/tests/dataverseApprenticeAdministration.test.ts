import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApprenticeAdministration } from '../services/dataverseApprenticeAdministration'
import { profileToForm } from '../utils/apprenticeAdministration'

const sdk = vi.hoisted(() => ({
  list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(),
  users: vi.fn(), user: vi.fn(), privileges: vi.fn(), shares: vi.fn(), progress: vi.fn(),
}))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({
  Shaunar_apprenticesService: { getAll: sdk.list, get: sdk.get, create: sdk.create, update: sdk.update },
}))
vi.mock('../generated/services/SystemusersService', () => ({
  SystemusersService: { getAll: sdk.users, get: sdk.user },
}))
vi.mock('../generated/services/RetrieveUserPrivilegesService', () => ({
  RetrieveUserPrivilegesService: { RetrieveUserPrivileges: sdk.privileges },
}))
vi.mock('../services/dataverseManagerAssignments', () => ({ readManagerAssignments: sdk.shares }))
vi.mock('../services/dataverseProgressService', () => ({ readProgress: sdk.progress }))

const apprenticeId = '00000000-0000-4000-8000-000000000001'
const userId = '00000000-0000-4000-8000-000000000002'
const email = "example.o'brien@example.test"
const account = { id: userId, name: 'Example Apprentice', email }
const user = { systemuserid: userId, fullname: account.name, domainname: email }
const row = {
  shaunar_apprenticeid: apprenticeId, shaunar_fullname: account.name, shaunar_preferredname: 'Example',
  shaunar_apprenticereference: 'APSI-TEST-101', shaunar_programme: 'Software Engineering', shaunar_pathway: 'Cloud',
  shaunar_level: 6, shaunar_startdate: '2026-02-01', shaunar_expectedcompletiondate: '2028-04-01',
  shaunar_apprenticeshipstatus: 587780001, statecode: 0, versionnumber: 55,
  _shaunar_dataverseuser_value: userId, _ownerid_value: userId,
}
const success = <T,>(data: T) => ({ success: true, data })
const input = {
  fullName: ' Example Apprentice ', preferredName: 'Example', reference: 'APSI-TEST-101',
  programme: 'Software Engineering', pathway: 'Cloud', level: '6', startDate: '2026-02-01',
  expectedCompletionDate: '2028-04-01', status: 'Active' as const,
}

describe('Dataverse apprentice administration', () => {
  const service = createApprenticeAdministration(true)

  beforeEach(() => {
    vi.resetAllMocks()
    sdk.get.mockResolvedValue(success(row))
    sdk.list.mockResolvedValue(success([]))
    sdk.users.mockResolvedValue(success([user]))
    sdk.user.mockResolvedValue(success(user))
    sdk.privileges.mockResolvedValue(success({
      RolePrivileges: [{ PrivilegeName: 'prvReadshaunar_Apprentice', Depth: 'Basic' }],
    }))
    sdk.create.mockResolvedValue(success(undefined))
    sdk.update.mockResolvedValue(success(undefined))
    sdk.shares.mockResolvedValue(new Map([[apprenticeId, ['Example Manager']]]))
    sdk.progress.mockResolvedValue({ academicRecords: [] })
  })

  it('paginates apprentice retrieval and resolves a scoped detail and linked account', async () => {
    sdk.list.mockResolvedValueOnce({ ...success([row]), skipToken: 'next' }).mockResolvedValueOnce(success([]))
    await expect(service.list()).resolves.toMatchObject([{ id: apprenticeId, status: 'Active', active: true, version: '55' }])
    expect(sdk.list).toHaveBeenNthCalledWith(2, expect.objectContaining({ skipToken: 'next' }))
    await expect(service.getDetail(apprenticeId)).resolves.toMatchObject({ account, managers: ['Example Manager'] })
    expect(sdk.progress).toHaveBeenCalledWith(expect.objectContaining({ id: apprenticeId }))
    expect(sdk.user).toHaveBeenCalledExactlyOnceWith(userId, expect.objectContaining({ select: ['systemuserid', 'fullname', 'domainname', 'internalemailaddress'] }))
  })

  it('looks up only the exact eligible user, escapes quotes and verifies existing Read access', async () => {
    await expect(service.findAccount(email)).resolves.toEqual(account)
    expect(sdk.users).toHaveBeenCalledWith(expect.objectContaining({
      top: 2, filter: expect.stringContaining("eq 'example.o''brien@example.test'"),
    }))
    expect(sdk.users.mock.calls[0]?.[0].filter).toContain('isdisabled eq false and islicensed eq true and accessmode eq 0')
    sdk.privileges.mockResolvedValue(success({ RolePrivileges: [] }))
    await expect(service.findAccount(email)).rejects.toMatchObject({ kind: 'invalid' })
  })

  it('prevents duplicate accounts and references before creating', async () => {
    sdk.list.mockResolvedValueOnce(success([row]))
    await expect(service.create(input, account)).rejects.toMatchObject({ kind: 'duplicate' })
    sdk.list.mockResolvedValueOnce(success([])).mockResolvedValueOnce(success([row]))
    await expect(service.create(input, account)).rejects.toMatchObject({ kind: 'duplicate' })
    expect(sdk.create).not.toHaveBeenCalled()
  })

  it.each([
    { status: 412, message: 'Precondition Failed' },
    { status: 400, code: '0x80060892', message: 'Duplicate' },
  ])('uses the server keys to handle a concurrent duplicate ($status)', async (error) => {
    sdk.create.mockResolvedValue({ success: false, data: null, error })
    await expect(service.create(input, account)).rejects.toMatchObject({ kind: 'duplicate' })
  })

  it('creates a profile with the selected user and record owner in a single request and verifies it', async () => {
    sdk.list.mockResolvedValueOnce(success([])).mockResolvedValueOnce(success([])).mockResolvedValueOnce(success([row]))
    await expect(service.create(input, account)).resolves.toBe(apprenticeId)
    expect(sdk.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      shaunar_fullname: 'Example Apprentice', shaunar_startdate: '2026-02-01', shaunar_level: 6,
      'shaunar_DataverseUser@odata.bind': `/systemusers(${userId})`, 'ownerid@odata.bind': `/systemusers(${userId})`,
    }))
  })

  it('does not save if the selected account has been replaced since lookup', async () => {
    await expect(service.create(input, { ...account, id: apprenticeId })).rejects.toMatchObject({ kind: 'conflict' })
    expect(sdk.create).not.toHaveBeenCalled()
  })

  it('rejects invalid values before calling Dataverse', async () => {
    await expect(service.create({ ...input, expectedCompletionDate: '2026-01-01' }, account)).rejects.toMatchObject({ kind: 'invalid' })
    await expect(service.create({ ...input, reference: 'wrong@example.test' }, account)).rejects.toMatchObject({ kind: 'invalid' })
    expect(sdk.users).not.toHaveBeenCalled()
    expect(sdk.create).not.toHaveBeenCalled()
  })

  it('updates only changed editable fields and clears the optional pathway', async () => {
    const original = await service.getProfile(apprenticeId)
    await service.update(original, { ...profileToForm(original), reference: 'ignored', preferredName: 'Updated', pathway: '' })
    expect(sdk.update).toHaveBeenCalledExactlyOnceWith(apprenticeId, { shaunar_preferredname: 'Updated', shaunar_pathway: null })
  })

  it('maps business On Hold to its Dataverse Choice without changing platform state', async () => {
    const original = await service.getProfile(apprenticeId)
    await service.update(original, { ...profileToForm(original), status: 'On Hold' })
    expect(sdk.update).toHaveBeenCalledExactlyOnceWith(apprenticeId, { shaunar_apprenticeshipstatus: 587780002 })
  })

  it('can retain an existing Planned value but cannot use it to create or change another profile', async () => {
    const original = await service.getProfile(apprenticeId)
    await expect(service.update(original, { ...profileToForm(original), status: 'Planned' })).rejects.toMatchObject({ kind: 'invalid' })
    await expect(service.create({ ...input, status: 'Planned' }, account)).rejects.toMatchObject({ kind: 'invalid' })
    sdk.get.mockResolvedValue(success({ ...row, shaunar_apprenticeshipstatus: 587780000 }))
    const planned = await service.getProfile(apprenticeId)
    await service.update(planned, { ...profileToForm(planned), preferredName: 'Updated' })
    expect(sdk.update).toHaveBeenCalledExactlyOnceWith(apprenticeId, { shaunar_preferredname: 'Updated' })
  })

  it('does not send updates for inactive, stale or unchanged profiles', async () => {
    const original = await service.getProfile(apprenticeId)
    await service.update(original, profileToForm(original))
    sdk.get.mockResolvedValueOnce(success({ ...row, statecode: 1 }))
    await expect(service.update(original, input)).rejects.toMatchObject({ kind: 'conflict' })
    sdk.get.mockResolvedValueOnce(success({ ...row, versionnumber: 56 }))
    await expect(service.update(original, input)).rejects.toMatchObject({ kind: 'conflict' })
    expect(sdk.update).not.toHaveBeenCalled()
  })

  it('surfaces native Dataverse denials for writes and hides the underlying error details', async () => {
    const original = await service.getProfile(apprenticeId)
    const denied = { success: false, data: null, error: { status: 403, message: 'Sensitive error detail' } }
    sdk.update.mockResolvedValue(denied)
    await expect(service.update(original, { ...input, preferredName: 'New preferred name' })).rejects.toMatchObject({
      kind: 'denied', message: 'Dataverse did not grant access for this operation.',
    })
    sdk.create.mockResolvedValue(denied)
    await expect(service.create(input, account)).rejects.toMatchObject({ kind: 'denied' })
    await expect(createApprenticeAdministration(false).findAccount(email)).rejects.toMatchObject({ kind: 'denied' })
  })

  it('leaves optional details unavailable if permission to resolve them is missing', async () => {
    sdk.user.mockResolvedValue({ success: false, error: { status: 403 } })
    sdk.shares.mockRejectedValue(new Error('Unavailable'))
    await expect(service.getDetail(apprenticeId)).resolves.toMatchObject({
      profile: { id: apprenticeId }, account: undefined, managers: undefined,
    })
  })
})
