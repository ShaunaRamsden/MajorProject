import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { SkillCatalogue } from '../components/SkillCatalogue'
import { SkillsWorkspace } from '../components/SkillsWorkspace'
import { createProvisioningTestDouble } from '../mock/secureProvisioning'
import { SkillsPage } from '../pages/admin/SkillsPage'
import type { ManagerDirectorySnapshot } from '../services/managerAdministration'
import type { CatalogueSkill, SkillAssignment, SkillCommand, SkillForm } from '../services/skillsAdministration'
import { evidenceByKind, evidenceCoverage, validateSkill } from '../utils/skills'
import { ukToday } from '../utils/dates'

const form: SkillForm = { name: 'Fictional data modelling', description: 'Explain basic data relationships.', reference: 'DEMO-01', kind: 'Knowledge' }
const skill: CatalogueSkill = { id: 'skill-1', ...form, active: true, revision: 's1' }
const two: CatalogueSkill = { ...skill, id: 'skill-2', name: 'Fictional collaboration', reference: 'DEMO-02', kind: 'Behaviour' }
const assignment: SkillAssignment = { id: 'assigned', apprenticeId: 'a1', skillId: skill.id, stage: 'developing', updatedOn: '2026-12-01' }

const directory: ManagerDirectorySnapshot = {
  managers: [{ id: 'manager', name: 'Fictional Manager', eligible: true }, { id: 'next-manager', name: 'Next Manager', eligible: true }],
  apprentices: [
    { id: 'a1', name: 'Fictional Learner', reference: 'X-01', programme: 'Fictional programme',
      active: true, state: 'assigned', managerIds: ['manager'], revision: 'r1' },
    { id: 'a2', name: 'Example Learner', reference: 'X-02', programme: 'Fictional programme',
      active: true, state: 'assigned', managerIds: ['manager'], revision: 'r2' },
  ],
}

it('counts only recorded stages, separates unavailable catalogue classifications and shows empty coverage as unavailable', () => {
  const assignments = [assignment, { ...assignment, id: 'other', skillId: two.id, stage: 'evidenced' } as const,
    { ...assignment, id: 'missing', skillId: 'missing', stage: 'planned' } as const]
  expect(evidenceCoverage(assignments)).toEqual({ assigned: 3, evidenced: 1, developing: 1, planned: 1, gap: 2, rate: 33 })
  expect(evidenceCoverage([])).toMatchObject({ assigned: 0, evidenced: 0, gap: 0, rate: null })
  expect(evidenceByKind(assignments, [skill, two])).toMatchObject([
    { kind: 'Knowledge', assigned: 1, rate: 0 }, { kind: 'Skill', assigned: 0, rate: null },
    { kind: 'Behaviour', assigned: 1, rate: 100 }, { kind: 'Catalogue unavailable', assigned: 1, gap: 1, rate: 0 },
  ])
  expect(validateSkill({ ...form, name: '  ', description: 'x'.repeat(1001), reference: '' }).errors)
    .toMatchObject({ reference: expect.any(String), description: expect.any(String), name: expect.any(String) })
})

it('searches and filters the catalogue, counts distinct apprentices, sorts and restores detail focus', async () => {
  const user = userEvent.setup()
  render(<SkillCatalogue skills={[skill, two]} assignments={[assignment, { ...assignment, id: 'one-more' },
    { ...assignment, id: 'other', apprenticeId: 'a2' }]} />)
  const catalogue = screen.getByRole('region', { name: 'Skills catalogue' })
  const table = within(catalogue).getByRole('table')
  const sort = within(table).getByRole('button', { name: 'Assigned apprentices' })
  await user.click(sort)
  await user.click(sort)
  expect(within(table).getAllByRole('rowheader')[0]?.textContent).toBe(skill.name)
  expect(within(table).getByRole('row', { name: /Fictional data modelling.*2/ })).toBeTruthy()
  await user.type(within(catalogue).getByLabelText('Search catalogue'), form.reference)
  await user.selectOptions(within(catalogue).getByLabelText('Classification'), 'Behaviour')
  expect(within(catalogue).getByText('No catalogue skills match these filters.')).toBeTruthy()
  await user.click(within(catalogue).getByRole('button', { name: 'Clear catalogue filters' }))
  const trigger = within(within(catalogue).getByRole('table')).getByRole('button', { name: skill.name })
  await user.click(trigger)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: skill.name }))
  expect(screen.getByText(form.description)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Close catalogue details' }))
  expect(document.activeElement).toBe(trigger)
})

it('shows evidence gaps, filters assignments and distinguishes unassigned matrix cells', async () => {
  const user = userEvent.setup()
  render(<MemoryRouter><SkillsWorkspace skills={[skill, two]} apprentices={directory.apprentices} assignments={[
    assignment, { ...assignment, id: 'other', apprenticeId: 'a2', skillId: two.id, stage: 'evidenced' },
  ]} manager /></MemoryRouter>)
  expect(screen.getByText(/Official KSB coverage is unavailable/)).toBeTruthy()
  const gaps = screen.getByRole('table', { name: 'Skills requiring further evidence' })
  expect(within(gaps).getByText(skill.name)).toBeTruthy()
  expect(within(gaps).queryByText(two.name)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Show evidence matrix' }))
  expect(within(screen.getByRole('table', { name: 'Cohort evidence matrix' })).getAllByText('Not assigned')).toHaveLength(2)
  const assignments = screen.getByRole('region', { name: 'Assigned skills' })
  await user.selectOptions(within(assignments).getByLabelText('Apprentice'), 'a2')
  await user.selectOptions(within(assignments).getByLabelText('Classification'), 'Behaviour')
  await user.selectOptions(within(assignments).getByLabelText('Evidence stage'), 'evidenced')
  expect(within(assignments).getByText(two.name)).toBeTruthy()
  expect(within(assignments).queryByText(skill.name)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Update evidence stage' })).toBeNull()
})

const add = { kind: 'add-skill', requestId: 'add', values: form } as const

it('restricts catalogue writes to administrators, preserves stable references and prevents duplicate entries', async () => {
  const store = createProvisioningTestDouble(directory, { a1: 'owner', a2: 'second' })
  const admin = store.services('admin', true).skills
  expect(await store.services('reader', false).skills.save(add)).toEqual({ kind: 'denied' })
  const result = await admin.save(add)
  expect(result.kind).toBe('verified')
  expect(await admin.save(add)).toEqual(result)
  expect(await admin.save({ ...add, requestId: 'duplicate', values: { ...form, reference: 'demo-01' } })).toEqual({ kind: 'duplicate' })
  expect(await admin.save({ ...add, values: { ...form, name: 'Different payload' } })).toEqual({ kind: 'conflict' })
  const [row] = store.snapshot().catalogue
  const edit: SkillCommand = { kind: 'edit-skill', requestId: 'edit', id: row!.id, expectedRevision: row!.revision!, values: { ...form, name: 'Edited skill' } }
  expect(await admin.save({ ...edit, requestId: 'reference', values: { ...form, reference: 'DEMO-09' } })).toEqual({ kind: 'conflict' })
  expect(await admin.save(edit)).toMatchObject({ kind: 'verified' })
  expect(await admin.save({ ...edit, requestId: 'stale-edit' })).toEqual({ kind: 'conflict' })
  expect(store.snapshot().catalogue[0]).toMatchObject({ name: 'Edited skill', reference: form.reference })
  expect(store.snapshot().skillAssignments).toHaveLength(0)
})

it('rejects stale or unauthorised assignments, rolls back failures and replays a successful assignment and stage update', async () => {
  const store = createProvisioningTestDouble(directory, { a1: 'owner', a2: 'second' })
  const admin = store.services('admin', true).skills
  await admin.save(add)
  const [row] = store.snapshot().catalogue
  const command = { kind: 'assign-skill', requestId: 'assign', apprenticeId: 'a1', expectedRevision: 'r1',
    skillId: row!.id, stage: 'planned' } as const
  expect(await store.services('manager', false).skills.save(command)).toEqual({ kind: 'denied' })
  expect(await admin.save({ ...command, expectedRevision: 'stale' })).toEqual({ kind: 'conflict' })
  for (const fault of ['owner', 'share'] as const) {
    store.failNextVerification(fault)
    expect(await admin.save(command)).toEqual({ kind: 'rolled-back' })
    expect(store.snapshot().skillAssignments).toEqual([])
    expect(store.snapshot().receipts.assign).toBeUndefined()
  }
  const result = await admin.save(command)
  expect(result.kind).toBe('verified')
  expect(await admin.save(command)).toEqual(result)
  expect(await admin.save({ ...command, requestId: 'new-request' })).toEqual({ kind: 'duplicate' })
  const [created] = store.snapshot().skillAssignments
  expect(created?.access).toEqual({ ownerId: 'owner', managedManagerId: 'manager', unrelatedReaders: [] })
  store.addIndependentReader(created!.detail.id, 'independent-reader')
  const [saved] = store.snapshot().skillAssignments
  const update = { kind: 'update-stage', id: saved!.detail.id, requestId: 'update', expectedRevision: saved!.detail.revision!, stage: 'evidenced' } as const
  store.failNextVerification('share')
  expect(await admin.save(update)).toEqual({ kind: 'rolled-back' })
  expect(store.snapshot().skillAssignments[0]).toEqual(saved)
  const updated = await admin.save(update)
  expect(updated.kind).toBe('verified')
  expect(await admin.save(update)).toEqual(updated)
  expect(await admin.save({ ...update, requestId: 'stale-update' })).toEqual({ kind: 'conflict' })
  expect(store.snapshot().skillAssignments[0]).toMatchObject({
    access: saved?.access, detail: { stage: 'evidenced', updatedOn: ukToday(), apprenticeId: 'a1', skillId: row!.id },
  })
  const managers = store.services('admin', true).managers
  expect(await managers.change?.({ operation: 'reassign', requestId: 'reassign', apprenticeId: 'a1',
    managerId: 'next-manager', previousManagerId: 'manager', expectedRevision: 'r1' })).toMatchObject({ kind: 'verified' })
  expect(store.snapshot().skillAssignments[0]?.access).toEqual({
    ownerId: 'owner', managedManagerId: 'next-manager', unrelatedReaders: ['independent-reader'],
  })
  expect(await admin.save({ ...command, requestId: 'after-reassignment' })).toEqual({ kind: 'conflict' })
})

it('uses the gated forms to add, edit, assign and record evidence, then refreshes coverage', async () => {
  const user = userEvent.setup()
  const store = createProvisioningTestDouble(directory, { a1: 'owner', a2: 'second' })
  const list = async () => {
    const data = store.snapshot()
    return { skills: data.catalogue, assignments: data.skillAssignments.map(row => row.detail), apprentices: directory.apprentices }
  }
  const { rerender } = render(<SkillsPage service={{ list }} />)
  expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Add catalogue skill' })).disabled).toBe(true)
  rerender(<SkillsPage service={{ list, provisioning: store.services('admin', true).skills }} />)
  await user.click(await screen.findByRole('button', { name: 'Add catalogue skill' }))
  let editor = screen.getByRole('region', { name: 'Add catalogue skill' })
  await user.type(within(editor).getByLabelText('Skill name'), form.name)
  await user.type(within(editor).getByLabelText('Catalogue reference'), form.reference)
  await user.click(within(editor).getByRole('button', { name: 'Save skill' }))
  const catalogue = await screen.findByRole('table', { name: 'Skills catalogue' })
  await user.click(within(catalogue).getByRole('button', { name: form.name }))
  await user.click(screen.getByRole('button', { name: 'Edit catalogue skill' }))
  editor = screen.getByRole('region', { name: 'Edit catalogue skill' })
  expect(within(editor).getByLabelText<HTMLInputElement>('Catalogue reference').readOnly).toBe(true)
  await user.type(within(editor).getByLabelText('Catalogue description'), form.description)
  await user.click(within(editor).getByRole('button', { name: 'Save skill' }))
  await user.click(await screen.findByRole('button', { name: 'Assign skill' }))
  editor = screen.getByRole('region', { name: 'Assign skill' })
  await user.selectOptions(await within(editor).findByLabelText('Apprentice'), 'a1')
  await user.selectOptions(within(editor).getByLabelText('Catalogue skill'), store.snapshot().catalogue[0]!.id)
  await user.click(within(editor).getByRole('button', { name: 'Save skill' }))
  const assignedTable = await screen.findByRole('table', { name: 'Skills records' })
  await user.click(within(assignedTable).getByRole('button', { name: form.name }))
  await user.click(screen.getByRole('button', { name: 'Update evidence stage' }))
  editor = screen.getByRole('region', { name: 'Update evidence stage' })
  await user.selectOptions(within(editor).getByLabelText('Evidence stage'), 'evidenced')
  await user.click(within(editor).getByRole('button', { name: 'Save skill' }))
  expect((await screen.findByRole('region', { name: 'Evidence coverage' })).textContent).toContain('Evidence coverage100%')
  expect(store.snapshot().catalogue[0]?.description).toBe(form.description)
})
