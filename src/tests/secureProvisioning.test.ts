import { describe, expect, it } from 'vitest'
import { createProvisioningTestDouble } from '../mock/secureProvisioning'
import type { ManagerDirectorySnapshot } from '../services/managerAdministration'
import { planAssignment } from '../services/managerAdministration'
import { assessmentForm } from '../utils/academicAdministration'
import { academicSummary } from '../utils/progress'

const directory: ManagerDirectorySnapshot = {
  managers: [{ id: 'm1', name: 'Example Manager', eligible: true }, { id: 'm2', name: 'Example Supervisor', eligible: true }],
  apprentices: [
    { id: 'a1', name: 'Example Apprentice', reference: 'TEST-01', programme: 'Example', state: 'assigned', active: true, managerIds: ['m1'], revision: 'r1' },
    { id: 'a2', name: 'Unassigned Apprentice', reference: 'TEST-02', programme: 'Example', state: 'unassigned', active: true, managerIds: [], revision: 'r2' },
  ],
}
const values = assessmentForm({ id: '', apprenticeId: '', assessment: 'Fictional entry', module: 'Example module', mark: null, markedOn: null })
const input = { requestId: 'request-1', apprenticeId: 'a1', expectedRevision: 'r1', values }

function fixture() {
  const store = createProvisioningTestDouble(directory, { a1: 'owner-a', a2: 'owner-b' })
  const admin = store.services('operator', true)
  const reader = store.services('reader', false)
  function assignment(apprenticeId = 'a1', managerId: string | null = 'm2', requestId = 'assignment-1') {
    const command = planAssignment(store.snapshot().directory, apprenticeId, managerId, requestId)
    if ('error' in command) throw new Error(command.error)
    return command
  }
  return { store, admin, reader, assignment }
}

describe('fictional provisioning transaction double', () => {
  it('assigns an unassigned apprentice, reassigns and removes; changing each revision', async () => {
    const { store, admin, assignment } = fixture()
    const assign = assignment('a2', 'm1')
    expect((await admin.managers.change?.(assign))?.kind).toBe('verified')
    const reassign = assignment('a2', 'm2', 'assignment-2')
    expect(reassign.expectedRevision).not.toBe(assign.expectedRevision)
    expect((await admin.managers.change?.(reassign))?.kind).toBe('verified')
    expect((await admin.managers.change?.(assignment('a2', null, 'assignment-3')))?.kind).toBe('verified')
    expect(store.snapshot().directory.apprentices[1]).toMatchObject({ state: 'unassigned', managerIds: [] })
  })

  it('enforces authorised changes and rejects concurrent requests on a stale revision', async () => {
    const { admin, reader, assignment } = fixture()
    const command = assignment()
    await expect(reader.managers.change?.(command)).resolves.toEqual({ kind: 'denied' })
    const results = await Promise.all([admin.managers.change?.(command),
      admin.managers.change?.({ ...command, requestId: 'assignment-2' })])
    expect(results.map(result => result?.kind)).toEqual(['verified', 'conflict'])
  })

  it('creates an unmarked assessment with apprentice ownership and exactly the managed manager', async () => {
    const { store, admin, reader } = fixture()
    await expect(reader.provisioning.create(input)).resolves.toEqual({ kind: 'denied' })
    await expect(admin.provisioning.create(input)).resolves.toMatchObject({ kind: 'verified' })
    expect(store.snapshot().records[0]).toMatchObject({
      detail: { mark: null, markedOn: null },
      access: { ownerId: 'owner-a', managedManagerId: 'm1', unrelatedReaders: [] },
    })
    expect(academicSummary(store.snapshot().records.map(row => row.detail)).marked).toBe(0)
  })

  it('replays an identical request, rejects changed payloads and prevents an equivalent second assessment', async () => {
    const { store, admin } = fixture()
    const first = await admin.provisioning.create(input)
    expect(await admin.provisioning.create(input)).toEqual(first)
    await expect(admin.provisioning.create({ ...input, values: { ...values, module: 'Another module' } })).resolves.toEqual({ kind: 'conflict' })
    await expect(admin.provisioning.create({ ...input, requestId: 'different-id' })).resolves.toEqual({ kind: 'conflict' })
    expect(store.snapshot().records).toHaveLength(1)
  })

  it.each(['owner', 'share'] as const)('rolls back the record and receipt when %s verification fails', async (kind) => {
    const { store, admin } = fixture()
    const baseline = store.snapshot()
    store.failNextVerification(kind)
    await expect(admin.provisioning.create(input)).resolves.toEqual({ kind: 'rolled-back' })
    expect(store.snapshot()).toEqual(baseline)
    await expect(admin.provisioning.create(input)).resolves.toMatchObject({ kind: 'verified' })
  })

  it('serialises a manager reassignment against creation and rejects a stale create', async () => {
    const { store, admin, assignment } = fixture()
    const [change, create] = await Promise.all([admin.managers.change?.(assignment()), admin.provisioning.create(input)])
    expect(change?.kind).toBe('verified')
    expect(create.kind).toBe('conflict')
    expect(store.snapshot().records).toHaveLength(0)
    const candidate = (await admin.provisioning.candidates())[0]!
    await admin.provisioning.create({ ...input, expectedRevision: candidate.revision })
    expect(store.snapshot().records[0]?.access.managedManagerId).toBe('m2')
  })

  it('leaves unrelated legacy grants in place when removing a managed assignment', async () => {
    const { store, admin, assignment } = fixture()
    const created = await admin.provisioning.create(input)
    if (created.kind !== 'verified') throw new Error('Expected a fictional assessment.')
    store.addIndependentReader(created.assessmentId, 'external-reader')
    await admin.managers.change?.(assignment('a1', null))
    expect(store.snapshot().records[0]?.access).toEqual({
      ownerId: 'owner-a', managedManagerId: null, unrelatedReaders: ['external-reader'],
    })
  })

  it('preserves existing state and grants after a partial reassignment fails', async () => {
    const { store, admin, assignment } = fixture()
    await admin.provisioning.create(input)
    const baseline = store.snapshot()
    store.failNextVerification('share')
    await expect(admin.managers.change?.(assignment())).resolves.toEqual({ kind: 'rolled-back' })
    expect(store.snapshot()).toEqual(baseline)
    store.failNextClaim()
    await expect(admin.managers.change?.(assignment())).resolves.toEqual({ kind: 'conflict' })
    expect(store.snapshot()).toEqual(baseline)
  })

  it('accepts a late actual submission and genuine zero in a secured edit; rejects invalid dates and reader writes', async () => {
    const { store, admin, reader } = fixture()
    await admin.provisioning.create(input)
    const assessment = store.snapshot().records[0]!.detail
    await expect(admin.provisioning.update(assessment, { ...values, submittedOn: '2026-02-30' })).rejects.toThrow('Check the assessment')
    await expect(admin.provisioning.update(assessment, { ...values, mark: '0' })).rejects.toThrow('Check the assessment')
    await expect(reader.provisioning.update(assessment, values)).rejects.toThrow('denied')
    await admin.provisioning.update(assessment, {
      ...values, mark: '0', markedOn: '2026-12-07', submissionDueOn: '2026-12-05', submittedOn: '2026-12-06',
    })
    expect(store.snapshot().records[0]?.detail).toMatchObject({ mark: 0, submittedOn: '2026-12-06' })
    expect(academicSummary(store.snapshot().records.map(row => row.detail)).average).toBe(0)
  })
})
