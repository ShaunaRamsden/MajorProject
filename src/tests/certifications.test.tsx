import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { CertificationWorkspace } from '../components/CertificationWorkspace'
import { createProvisioningTestDouble } from '../mock/secureProvisioning'
import type { Certification } from '../models/progress'
import { CertificationsPage } from '../pages/admin/CertificationsPage'
import type { CertificationCommand, CertificationForm } from '../services/certificationAdministration'
import type { ManagerDirectorySnapshot } from '../services/managerAdministration'
import { certificationExpiry, certificationSummary, certificationTarget, validateCertification } from '../utils/certifications'
import { shiftDays, ukToday } from '../utils/dates'

const today = '2028-02-29'
const planned: CertificationForm = {
  name: 'Fictional Cloud Design', provider: 'Example Institute', status: 'planned',
  targetOn: '2025-12-15', achievedOn: '', expiresOn: '',
}
const earned: CertificationForm = { ...planned, status: 'achieved', achievedOn: '2025-12-12', expiresOn: '2028-03-30' }

it('uses the UK calendar and a configurable inclusive warning while preserving achievement after expiry', () => {
  const achieved = { ...earned, status: 'achieved' } as const
  const expired = { ...achieved, expiresOn: shiftDays(today, -1) }
  expect(certificationExpiry(expired, today)).toBe('expired')
  expect(certificationExpiry({ ...achieved, expiresOn: today }, today)).toBe('expiring')
  expect(certificationExpiry(achieved, today)).toBe('expiring')
  expect(certificationExpiry(achieved, today, 29)).toBe('current')
  expect(certificationExpiry({ ...achieved, expiresOn: shiftDays(today, 31) }, today)).toBe('current')
  expect(certificationExpiry({ ...achieved, expiresOn: null }, today)).toBe('unknown')
  expect(certificationExpiry(planned, today)).toBe('pending')
  expect(certificationTarget(achieved, today)).toBeNull()
  expect(certificationTarget(planned, today)).toBe('Overdue target')
  expect(certificationTarget({ ...planned, targetOn: today }, today)).toBe('Target today')
  expect(certificationTarget({ ...planned, targetOn: '2028-03-01' }, today)).toBe('Upcoming target')
  expect(certificationTarget({ ...planned, targetOn: null }, today)).toBeNull()
  expect(certificationSummary([achieved, expired, planned, { ...planned, status: 'in-progress' }], today))
    .toEqual({ total: 4, achieved: 2, planned: 1, inProgress: 1, expired: 1, expiring: 1, rate: 50 })
  expect(certificationSummary([], today)).toEqual({ total: 0, achieved: 0, planned: 0, inProgress: 0, expiring: 0, expired: 0, rate: null })
})

it('validates real calendar dates and protects recorded achievement history', () => {
  expect(validateCertification({ ...earned, targetOn: today, achievedOn: today, expiresOn: today }, today).errors).toEqual({})
  expect(validateCertification({ ...earned, targetOn: '2027-02-29', achievedOn: '2028-03-01' }, today).errors)
    .toMatchObject({ targetOn: expect.any(String), achievedOn: expect.any(String) })
  expect(validateCertification({ ...earned, expiresOn: '2025-12-11' }, today).errors).toHaveProperty('expiresOn')
  expect(validateCertification({ ...earned, achievedOn: '' }, today).errors).toHaveProperty('achievedOn')
  expect(validateCertification({ ...earned, achievedOn: '' }, today, { status: 'achieved' }).errors).toEqual({})
  expect(validateCertification({ ...earned, expiresOn: '2029-03-30' }, today, earned).errors).toHaveProperty('expiresOn')
  expect(validateCertification(planned, today, earned).errors).toHaveProperty('status')
  expect(validateCertification({ ...planned, expiresOn: today }, today).errors).toHaveProperty('expiresOn')
})

it('searches, filters, sorts and opens details without changing authorised totals', async () => {
  const user = userEvent.setup()
  const records: Certification[] = [
    { ...earned, id: 'c1', apprenticeId: 'a1' },
    { ...planned, name: 'Fictional Design', id: 'c2', apprenticeId: 'a2', provider: 'Training Institute' },
  ]
  render(<CertificationWorkspace records={records} today={today} apprentices={[{ id: 'a1', name: 'Learner A' }, { id: 'a2', name: 'Learner B' }]} />)
  const directory = screen.getByRole('region', { name: 'Certification records' })
  const table = within(directory).getByRole('table')
  const heading = within(table).getByRole('button', { name: 'Provider' })
  await user.click(heading)
  await user.click(heading)
  expect(within(table).getAllByRole('rowheader')[0]?.textContent).toBe('Fictional Design')
  await user.type(within(directory).getByLabelText('Search certifications'), 'learner a')
  await user.selectOptions(within(directory).getByLabelText('Apprentice'), 'a1')
  await user.selectOptions(within(directory).getByLabelText('Provider'), 'Example Institute')
  await user.selectOptions(within(directory).getByLabelText('Certification status'), 'achieved')
  await user.selectOptions(within(directory).getByLabelText('Expiry status'), 'expiring')
  await user.type(within(directory).getByLabelText('Expiring from'), '2028-03-30')
  await user.type(within(directory).getByLabelText('Expiring through'), '2028-03-30')
  expect(within(table).getAllByRole('row')).toHaveLength(2)
  const original = within(table).getByRole('button', { name: earned.name })
  await user.click(original)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: earned.name }))
  expect(screen.queryByRole('button', { name: 'Edit certification' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Close certification details' }))
  expect(document.activeElement).toBe(original)
  await user.selectOptions(within(directory).getByLabelText('Expiry status'), 'expired')
  expect(within(directory).getByText('No certifications match these filters.')).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Certification summary' }).textContent).toContain('Achievement rate50%')
  await user.click(within(directory).getByRole('button', { name: 'Clear filters' }))
  expect(within(directory).getAllByRole('row')).toHaveLength(3)
})

const directory: ManagerDirectorySnapshot = {
  managers: [{ id: 'manager', name: 'Fictional Manager', eligible: true }, { id: 'manager-2', name: 'Second Manager', eligible: true }],
  apprentices: [{ id: 'a1', name: 'Example Learner', reference: 'TEST-01', programme: 'Example Programme',
    active: true, state: 'assigned', managerIds: ['manager'], revision: 'r1' }],
}
const create = { kind: 'create', requestId: 'create', apprenticeId: 'a1', expectedRevision: 'r1', values: planned } as const

it('shares the provisioning transaction with assignment and enforces ownership, replay, revisions and rollback', async () => {
  const store = createProvisioningTestDouble(directory, { a1: 'owner' })
  const admin = store.services('admin', true)
  const reader = store.services('reader', false)
  expect(await reader.certifications.save(create)).toEqual({ kind: 'denied' })
  expect(await admin.certifications.save({ ...create, expectedRevision: 'old' })).toEqual({ kind: 'conflict' })
  for (const fault of ['owner', 'share'] as const) {
    store.failNextVerification(fault)
    expect(await admin.certifications.save(create)).toEqual({ kind: 'rolled-back' })
    expect(store.snapshot()).toMatchObject({ certifications: [], receipts: {} })
  }
  const receipt = await admin.certifications.save(create)
  expect(receipt.kind).toBe('verified')
  expect(await admin.certifications.save(create)).toEqual(receipt)
  expect(await store.services('different', true).certifications.save(create)).toEqual({ kind: 'conflict' })
  expect(await admin.certifications.save({ ...create, values: { ...planned, name: 'Changed input' } })).toEqual({ kind: 'conflict' })
  const [saved] = store.snapshot().certifications
  expect(saved?.access).toEqual({ ownerId: 'owner', managedManagerId: 'manager', unrelatedReaders: [] })
  const update: CertificationCommand = { kind: 'update', requestId: 'update', id: saved!.detail.id,
    expectedRevision: saved!.detail.revision!, values: earned }
  store.failNextVerification('share')
  expect(await admin.certifications.save(update)).toEqual({ kind: 'rolled-back' })
  expect(store.snapshot().certifications[0]).toEqual(saved)
  const updated = await admin.certifications.save(update)
  expect(updated.kind).toBe('verified')
  expect(await admin.certifications.save(update)).toEqual(updated)
  expect(await admin.certifications.save({ ...update, requestId: 'stale-update' })).toEqual({ kind: 'conflict' })
  expect(await admin.managers.change?.({ operation: 'reassign', requestId: 'reassign', apprenticeId: 'a1',
    managerId: 'manager-2', previousManagerId: 'manager', expectedRevision: 'r1' })).toMatchObject({ kind: 'verified' })
  expect(store.snapshot().certifications[0]?.access).toEqual({ ownerId: 'owner', managedManagerId: 'manager-2', unrelatedReaders: [] })
  expect(await admin.certifications.save({ ...create, requestId: 'after-reassignment' })).toEqual({ kind: 'conflict' })
})

it('gates production writes and recalculates the directory after fictional create, edit and achievement', async () => {
  const user = userEvent.setup()
  const store = createProvisioningTestDouble(directory, { a1: 'owner' })
  const list = async () => ({ records: store.snapshot().certifications.map(item => item.detail), apprentices: directory.apprentices })
  const { rerender } = render(<CertificationsPage service={{ list }} />)
  expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Add certification' })).disabled).toBe(true)
  const provision = store.services('admin', true).certifications
  let lost = true
  const requests: string[] = []
  rerender(<CertificationsPage service={{ list, provisioning: { ...provision, save: async command => {
    requests.push(command.requestId)
    const result = await provision.save(command)
    if (lost) { lost = false; throw new Error('Fictional response loss') }
    return result
  } } }} />)
  await user.click(await screen.findByRole('button', { name: 'Add certification' }))
  const form = screen.getByRole('region', { name: 'Add certification' })
  await user.selectOptions(await within(form).findByLabelText('Apprentice'), 'a1')
  await user.type(within(form).getByLabelText('Certification title'), planned.name)
  await user.type(within(form).getByLabelText('Provider'), planned.provider)
  await user.click(within(form).getByRole('button', { name: 'Save certification' }))
  await user.click(await within(form).findByRole('button', { name: 'Retry same request' }))
  expect(requests[0]).toBe(requests[1])
  expect(store.snapshot().certifications).toHaveLength(1)
  const open = async () => {
    const table = await screen.findByRole('table', { name: 'Certifications' })
    await user.click(await within(table).findByRole('button', { name: planned.name }))
  }
  await open()
  await user.click(screen.getByRole('button', { name: 'Edit certification' }))
  const editor = screen.getByRole('region', { name: 'Edit certification' })
  const provider = await within(editor).findByLabelText('Provider')
  await user.clear(provider)
  await user.type(provider, 'Fictional Academy')
  await user.click(within(editor).getByRole('button', { name: 'Save certification' }))
  await open()
  await user.click(screen.getByRole('button', { name: 'Record achievement' }))
  const achievement = screen.getByRole('region', { name: 'Record achievement' })
  await user.type(await within(achievement).findByLabelText('Expiry date'), shiftDays(ukToday(), 14))
  await user.click(within(achievement).getByRole('button', { name: 'Save certification' }))
  const summary = await screen.findByRole('region', { name: 'Certification summary' })
  expect(summary.textContent).toContain('Achievement rate100%')
  expect(summary.textContent).toContain('Expiring soon1')
  expect(store.snapshot().certifications[0]?.detail).toMatchObject({ provider: 'Fictional Academy', status: 'achieved' })
})
