import { describe, expect, it, vi } from 'vitest'
import { planAssignment, submitAssignment, type ManagerDirectorySnapshot } from '../services/managerAdministration'

const directory: ManagerDirectorySnapshot = {
  managers: [
    { id: 'manager-a', name: 'Fictional Manager A', eligible: true },
    { id: 'manager-b', name: 'Fictional Manager B', eligible: true },
    { id: 'disabled', name: 'Fictional Disabled Manager', eligible: false },
  ],
  apprentices: [
    { id: 'one', name: 'Fictional One', active: true, reference: 'TEST-01', programme: 'Software', state: 'unassigned', managerIds: [], revision: 'v1' },
    { id: 'two', name: 'Fictional Two', active: true, reference: 'TEST-02', programme: 'Software', state: 'assigned', managerIds: ['manager-a'], revision: 'v2' },
    { id: 'three', name: 'Fictional Three', active: true, reference: 'TEST-03', programme: 'Software', state: 'review', managerIds: ['manager-a', 'manager-b'] },
  ],
}

describe('manager assignment client contract', () => {
  it.each([
    ['one', 'manager-a', 'assign', null, 'v1'],
    ['two', 'manager-b', 'reassign', 'manager-a', 'v2'],
    ['two', null, 'remove', 'manager-a', 'v2'],
  ] as const)('prepares %s with a revision and request ID', (apprenticeId, managerId, operation, previousManagerId, expectedRevision) => {
    expect(planAssignment(directory, apprenticeId, managerId, 'request-1')).toEqual({
      apprenticeId, managerId, operation, previousManagerId, expectedRevision, requestId: 'request-1',
    })
  })

  it.each([
    ['two', 'manager-a', /already assigned/],
    ['one', 'disabled', /eligible APSI manager/],
    ['one', 'outside', /eligible APSI manager/],
    ['one', null, /no assignment/],
    ['three', 'manager-a', /Review the existing access/],
  ] as const)('rejects invalid or conflicting selection %s %s', (id, manager, error) => {
    expect(planAssignment(directory, id, manager, 'request-1')).toEqual({ error: expect.stringMatching(error) })
  })

  it('requires evidence of the expected final state and preserves a retry request ID', async () => {
    const command = planAssignment(directory, 'two', 'manager-b', 'request-2')
    if ('error' in command) throw new Error(command.error)
    const change = vi.fn()
      .mockRejectedValueOnce(new Error('Transport timed out'))
      .mockResolvedValueOnce({ kind: 'verified', requestId: 'request-2', apprenticeId: 'two', managerId: 'manager-b' })
      .mockResolvedValueOnce({ kind: 'verified', requestId: 'request-2', apprenticeId: 'two', managerId: 'manager-a' })
    expect(await submitAssignment(change, command)).toBe('unverified')
    expect(await submitAssignment(change, command)).toBe('verified')
    expect(await submitAssignment(change, command)).toBe('unverified')
    expect(change.mock.calls.slice(0, 2)).toEqual([[command], [command]])
  })

  it.each(['denied', 'conflict', 'rolled-back'] as const)('does not report success for a server %s outcome', async (kind) => {
    const command = planAssignment(directory, 'two', null, 'request-3')
    if ('error' in command) throw new Error(command.error)
    expect(await submitAssignment(async () => ({ kind }), command)).toBe(kind)
  })
})
