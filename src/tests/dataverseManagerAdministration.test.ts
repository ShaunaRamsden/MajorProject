import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dataverseManagerAdministration } from '../services/dataverseManagerAdministration'
import { readManagerApprenticeIds } from '../services/dataverseManagerAssignments'

const reads = vi.hoisted(() => ({ managers: vi.fn(), apprentices: vi.fn(), assignments: vi.fn() }))
vi.mock('../generated/services/SystemusersService', () => ({ SystemusersService: { getAll: reads.managers } }))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({ Shaunar_apprenticesService: { getAll: reads.apprentices } }))
vi.mock('../services/dataverseAssignmentOperation', () => ({ hasAssignmentBinding: true, readAssignmentScope: reads.assignments }))

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const profile = id(1)
const other = id(2)
const manager = id(3)
const anotherManager = id(4)
const generation = id(5)
const page = (data: unknown[]) => ({ success: true, data })
const response = (...rows: unknown[]) => ({ success: true, data: { Assignments: JSON.stringify(rows) } })
const assigned = { apprenticeId: profile, managerId: manager, state: 'assigned' }
const apprentice = {
  shaunar_apprenticeid: profile, shaunar_fullname: 'Fictional Apprentice', shaunar_apprenticereference: 'TEST-01',
  shaunar_programme: 'Software Engineering', statecode: 0,
}

describe('Dataverse manager assignment reads', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    const person = {
      systemuserid: manager, fullname: 'Fictional Manager', isdisabled: false, islicensed: true,
      accessmode: 0, applicationid: null, azureactivedirectoryobjectid: id(11),
    }
    reads.managers.mockResolvedValue(page([person, { ...person, systemuserid: anotherManager, fullname: 'Other Manager' }]))
    reads.apprentices.mockResolvedValue(page([apprentice, { ...apprentice, shaunar_apprenticeid: other }]))
  })

  it('reports a provisioned primary manager and an explicitly unassigned onboarded profile', async () => {
    reads.assignments.mockResolvedValue(response({ ...assigned, revision: generation },
      { apprenticeId: other, managerId: null, state: 'unassigned', revision: id(6) }))
    await expect(dataverseManagerAdministration.load()).resolves.toMatchObject({
      managers: [{ id: manager, eligible: true }, { id: anotherManager, eligible: true }],
      apprentices: [
        { id: profile, managerIds: [manager], state: 'assigned', revision: generation },
        { id: other, managerIds: [], state: 'unassigned', revision: id(6) },
      ],
    })
    expect(reads.assignments).toHaveBeenCalledWith(`${profile},${other}`, true)
    expect(dataverseManagerAdministration.change).toBeUndefined()
  })

  it('marks missing and invalid assignments for review', async () => {
    reads.assignments.mockResolvedValue(response({ ...assigned, state: 'review' }))
    const result = await dataverseManagerAdministration.load()
    expect(result.apprentices.map(row => row.state)).toEqual(['review', 'review'])
    expect(result.apprentices.every(row => row.revision === undefined)).toBe(true)
  })

  it('refreshes scope on reassignment or removal and ignores independent read grants', async () => {
    reads.assignments.mockResolvedValueOnce(response(assigned)).mockResolvedValueOnce(response()).mockResolvedValueOnce(response())
    const nativeReadable = [profile, other]
    await expect(readManagerApprenticeIds(nativeReadable, manager)).resolves.toEqual(new Set([profile]))
    await expect(readManagerApprenticeIds(nativeReadable, manager)).resolves.toEqual(new Set())
    await expect(readManagerApprenticeIds(nativeReadable, manager)).resolves.toEqual(new Set())
    expect(reads.assignments).toHaveBeenCalledTimes(3)
  })

  it('requires the current caller to match the response and propagates denial', async () => {
    reads.assignments.mockResolvedValueOnce(response(assigned)).mockResolvedValueOnce({ success: false, error: { status: 403 } })
    await expect(readManagerApprenticeIds([profile], anotherManager)).resolves.toEqual(new Set())
    await expect(readManagerApprenticeIds([profile], manager)).rejects.toMatchObject({ status: 403 })
  })

  it('rejects duplicates, unexpected rows and stale admin revisions', async () => {
    reads.assignments.mockResolvedValueOnce(response(assigned, assigned))
      .mockResolvedValueOnce(response({ ...assigned, apprenticeId: other }))
      .mockResolvedValueOnce(response(assigned))
    await expect(readManagerApprenticeIds([profile], manager)).rejects.toThrow('Invalid Dataverse assignment')
    await expect(readManagerApprenticeIds([profile], manager)).rejects.toThrow('Invalid Dataverse assignment')
    await expect(dataverseManagerAdministration.load()).rejects.toThrow('Invalid Dataverse assignment')
  })
})
