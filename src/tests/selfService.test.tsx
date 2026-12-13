import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from '../App'
import { makeDemoProgress } from '../mock/progress'
import { createProvisioningTestDouble } from '../mock/secureProvisioning'
import { planAssignment } from '../services/managerAdministration'
import type { SelfServiceCommand, Submission, SubmissionType } from '../services/selfService'

const today = '2026-12-05'
const reportedOn = '2026-12-03'
const apprentice = 'fictional-apprentice'
const manager = 'fictional-manager'
const other = 'replacement-manager'

function setup() {
  const progress = makeDemoProgress(today)
  const id = progress.apprentice.id
  const server = createProvisioningTestDouble({
    apprentices: [{ id, name: 'Alex Morgan', programme: progress.apprentice.programme, reference: 'DEMO-1',
      active: true, managerIds: [manager], state: 'assigned', revision: 'assignment-1' }],
    managers: [{ id: manager, name: 'First manager', eligible: true }, { id: other, name: 'Replacement manager', eligible: true }],
  }, { [id]: apprentice }, [progress])
  return { server, progress, id, own: server.services(apprentice, false).selfService,
    managerService: server.services(manager, false).selfService, otherService: server.services(other, false).selfService,
    admin: server.services('fictional-admin', true) }
}

function contribution(type: SubmissionType = 'milestone', targetId = 'm1',
  values: Extract<SelfServiceCommand, { operation: 'contribute' }>['values'] = { reportedOn, description: 'Fictional evidence' }) {
  return { operation: 'contribute' as const, requestId: crypto.randomUUID(), type, targetId, values, submit: true }
}

function decision(item: Submission, next: Extract<SelfServiceCommand, { operation: 'review' }>['decision'] = 'Approved') {
  return { operation: 'review' as const, requestId: crypto.randomUUID(), id: item.id, revision: item.revision,
    assignmentRevision: item.assignmentRevision, decision: next, feedback: 'Reviewed fictional contribution.' }
}

describe('secure local self-service', () => {
  it('resolves the trusted caller and denies unrelated targets and anonymous writes', async () => {
    const { own, otherService } = setup()
    expect((await own.own())?.preferredName).toBe('Alex')
    expect(await otherService.own()).toBeUndefined()
    expect(await otherService.send(contribution())).toEqual({ kind: 'denied' })
    expect(await own.send(contribution('milestone', 'another-apprentice-record'))).toEqual({ kind: 'denied' })
    expect(await own.own()).toMatchObject({ submissions: [] })
  })

  it('updates only preferred name and rejects stale or protected profile changes', async () => {
    const { own, server, progress } = setup()
    const revision = (await own.own())!.revision
    const update = { operation: 'profile' as const, requestId: crypto.randomUUID(), preferredName: '  Lex  ', revision }
    expect(await own.send(update)).toMatchObject({ kind: 'verified' })
    expect(server.personalProgress(apprentice)?.apprentice).toEqual({ ...progress.apprentice, preferredName: 'Lex' })
    const protectedUpdate = { ...update, requestId: crypto.randomUUID(), ownerId: 'other' }
    expect(await own.send(protectedUpdate)).toEqual({ kind: 'invalid' })
    expect(await own.send({ ...update, requestId: crypto.randomUUID() })).toEqual({ kind: 'conflict' })
  })

  it('rejects unknown operations, malformed dates, marks, and extra achievement fields', async () => {
    const { own } = setup()
    const command = contribution('academic', 'a1', { reportedOn })
    expect(await own.send({ ...command, operation: 'delete' } as unknown as SelfServiceCommand)).toEqual({ kind: 'invalid' })
    expect(await own.send({ ...command, values: { reportedOn: '2026-02-30' } })).toEqual({ kind: 'invalid' })
    const protectedValues = { reportedOn, mark: 100 }
    expect(await own.send({ ...command, values: protectedValues })).toEqual({ kind: 'invalid' })
    const certification = contribution('certification', 'c3', { reportedOn, description: 'Fictional credential' })
    const awarded = { ...certification, status: 'achieved' }
    expect(await own.send(awarded)).toEqual({ kind: 'invalid' })
  })

  it('records academic submissions with administrator approval and preserves formal results', async () => {
    const { own, admin, managerService, server, progress } = setup()
    expect(await own.send(contribution('academic', 'a1', { reportedOn }))).toMatchObject({ kind: 'verified' })
    expect(server.personalProgress(apprentice)?.academicRecords[0]).toEqual(progress.academicRecords[0])
    expect(await managerService.queue()).toEqual([])
    const [item] = await admin.selfService.queue()
    expect(await managerService.send(decision(item!))).toEqual({ kind: 'denied' })
    expect(await admin.selfService.send(decision(item!))).toMatchObject({ kind: 'verified' })
    expect(server.personalProgress(apprentice)?.academicRecords[0]).toEqual({ ...progress.academicRecords[0], submittedOn: reportedOn })
    expect(await own.send(contribution('academic', 'a1', { reportedOn: '2026-12-04' }))).toMatchObject({ kind: 'verified' })
    expect(server.personalProgress(apprentice)?.academicRecords[0]?.submittedOn).toBe(reportedOn)
  })

  it.each([
    ['milestone', 'm1'], ['certification', 'c3'], ['skill', 'as5'], ['reflection', 'r1'],
  ] as const)('keeps a %s submission separate until an authorised decision', async (type, id) => {
    const { own, admin, managerService, server, progress } = setup()
    const command = contribution(type, id, { description: 'Fictional development contribution',
      ...(['certification', 'milestone'].includes(type) ? { reportedOn } : {}),
      ...(type === 'reflection' ? { goals: 'Fictional development goal.' } : {}) })
    expect(await own.send(command)).toMatchObject({ kind: 'verified' })
    expect(server.personalProgress(apprentice)).toEqual(progress)
    const reviewer = type === 'certification' ? admin.selfService : managerService
    const [item] = await reviewer.queue()
    const approve = decision(item!)
    expect(await own.send(approve)).toEqual({ kind: 'denied' })
    expect(await reviewer.send(approve)).toMatchObject({ kind: 'verified' })
    const updated = server.personalProgress(apprentice)!
    expect(updated.reviews).toEqual(progress.reviews)
    if (type === 'milestone') expect(updated.milestones[0]).toEqual({ ...progress.milestones[0], completedOn: reportedOn })
    if (type === 'certification') {
      expect(updated.certifications.slice(0, 2)).toEqual(progress.certifications.slice(0, 2))
      expect(updated.certifications[2]).toEqual({ ...progress.certifications[2], status: 'achieved', achievedOn: reportedOn })
    }
    if (type === 'skill') expect(updated.apprenticeSkills.find(row => row.id === id)).toMatchObject({ stage: 'evidenced' })
    expect((await own.own())!.submissions[0]).toMatchObject({ status: 'Approved', feedback: approve.feedback })
    expect(await reviewer.send({ ...approve, requestId: crypto.randomUUID() })).toEqual({ kind: 'conflict' })
  })

  it('keeps verified milestones and earlier achievements out of completion workflows', async () => {
    const { own } = setup()
    expect(await own.send(contribution('milestone', 'm5'))).toEqual({ kind: 'denied' })
    expect(await own.send(contribution('certification', 'c1'))).toEqual({ kind: 'denied' })
  })

  it('serialises duplicate attempts and returns the original receipt for the same command', async () => {
    const { own, managerService } = setup()
    const command = contribution()
    const [first, duplicate] = await Promise.all([own.send(command), own.send({ ...command, requestId: crypto.randomUUID() })])
    expect(first).toMatchObject({ kind: 'verified' })
    expect(duplicate).toEqual({ kind: 'conflict' })
    expect(await own.send({ ...command, values: { description: command.values.description, reportedOn } })).toEqual(first)
    expect(await own.send({ ...command, values: { reportedOn, description: 'Changed payload' } })).toEqual({ kind: 'conflict' })
    expect(await managerService.queue()).toHaveLength(1)
  })

  it('supports drafts, starts review, returns for amendment, keeps history and records rejection', async () => {
    const { own, managerService } = setup()
    const start = contribution()
    await own.send({ ...start, submit: false })
    expect(await managerService.queue()).toEqual([])
    const [draft] = (await own.own())!.submissions
    expect(draft?.status).toBe('Draft')
    await own.send({ ...start, requestId: crypto.randomUUID(), amendment: { id: draft!.id, revision: draft!.revision } })
    const [submitted] = await managerService.queue()
    expect(await managerService.send(decision(submitted!, 'Under review'))).toMatchObject({ kind: 'verified' })
    const [claimed] = await managerService.queue()
    expect(claimed?.status).toBe('Under review')
    expect(await managerService.send({ ...decision(claimed!, 'Returned for amendment'), feedback: '' })).toEqual({ kind: 'invalid' })
    await managerService.send(decision(claimed!, 'Returned for amendment'))
    const [returned] = (await own.own())!.submissions
    await own.send({ ...start, requestId: crypto.randomUUID(), values: { description: 'Revised progress' },
      amendment: { id: returned!.id, revision: returned!.revision } })
    const [resubmitted] = await managerService.queue()
    expect(resubmitted?.attempts).toHaveLength(2)
    await managerService.send(decision(resubmitted!, 'Rejected'))
    expect((await own.own())!.submissions[0]?.status).toBe('Rejected')
  })

  it('rechecks current assignment and invalidates a review opened against an earlier generation', async () => {
    const { own, managerService, otherService, admin, id } = setup()
    await own.send(contribution())
    const [item] = await managerService.queue()
    const reassignment = planAssignment(await admin.managers.load(), id, other, crypto.randomUUID())
    if ('error' in reassignment) throw new Error(reassignment.error)
    await admin.managers.change!(reassignment)
    expect(await managerService.queue()).toEqual([])
    expect(await managerService.send(decision(item!))).toEqual({ kind: 'denied' })
    expect(await otherService.send(decision(item!))).toEqual({ kind: 'conflict' })
    const [fresh] = await otherService.queue()
    expect(await otherService.send(decision(fresh!))).toMatchObject({ kind: 'verified' })
  })

  it('rolls back both authoritative and submission changes and retries the original request', async () => {
    const { own, managerService, server } = setup()
    await own.send(contribution())
    const [item] = await managerService.queue()
    const approve = decision(item!)
    const before = server.snapshot()
    server.failNextVerification('share')
    expect(await managerService.send(approve)).toEqual({ kind: 'rolled-back' })
    expect(server.snapshot()).toEqual(before)
    const accepted = await managerService.send(approve)
    expect(accepted).toMatchObject({ kind: 'verified' })
    expect(await managerService.send(approve)).toEqual(accepted)
  })
})

describe('self-service workspaces', () => {
  it('keeps hosted self-service write controls gated', async () => {
    const { progress } = setup()
    render(<MemoryRouter initialEntries={['/self-service']}><App source={{ kind: 'dataverse', workspace: {
      async getWorkspace() {
        return { kind: 'ready', identity: { fullName: 'Alex Morgan', firstName: 'Alex' },
          personal: { async getCurrentProgress() { return { kind: 'ready', progress, today } } } }
      },
    } }} /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'My profile and submissions' })).toBeTruthy()
    expect(screen.getByText('Online submissions and profile changes are awaiting Dataverse verification.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Submit for review' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Manager submission queue' })).toBeNull()
  })

  it('submits a reflection through the labelled form and shows the separate status', async () => {
    const { own, progress } = setup()
    const user = userEvent.setup()
    render(<MemoryRouter initialEntries={['/self-service?type=reflection']}><App source={{ kind: 'synthetic', selfService: own,
      progress: { async getCurrentProgress() { return { kind: 'ready', progress, today } } } }} /></MemoryRouter>)
    await user.selectOptions(await screen.findByLabelText('Record'), 'r1')
    await user.type(screen.getByLabelText('Personal reflection'), 'Fictional reflection')
    await user.type(screen.getByLabelText('Proposed goals'), 'Prepare a fictional demonstration')
    await user.click(screen.getByRole('button', { name: 'Submit for review' }))
    const history = screen.getByRole('region', { name: 'My submissions' })
    expect(await within(history).findByText('Review reflection · Submitted')).toBeTruthy()
    expect(within(history).getByText('Fictional reflection')).toBeTruthy()
  })
})
