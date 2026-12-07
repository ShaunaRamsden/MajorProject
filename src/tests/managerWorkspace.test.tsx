import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { makeDemoProgress } from '../mock/progress'
import type { ApprenticeProgress } from '../models/progress'
import type { ManagerAdministration, ManagerDirectorySnapshot } from '../services/managerAdministration'

const directory: ManagerDirectorySnapshot = {
  managers: [
    { id: 'manager-a', name: 'Fictional Ada', eligible: true },
    { id: 'manager-b', name: 'Fictional Ben', eligible: true },
  ],
  apprentices: [
    { id: 'apprentice-a', name: 'Fictional Apprentice A', programme: 'Software', reference: 'TEST-01', active: true,
      managerIds: ['manager-a'], state: 'assigned', revision: 'v1' },
    { id: 'apprentice-b', name: 'Fictional Apprentice B', programme: 'Data', reference: 'TEST-02', active: true,
      managerIds: [], state: 'unassigned', revision: 'v2' },
    { id: 'apprentice-c', name: 'Fictional Apprentice C', programme: 'Software', reference: 'TEST-03', active: true,
      managerIds: ['manager-a', 'manager-b'], state: 'review' },
  ],
}
const overview = {
  apprentices: [{ id: 'apprentice-a', name: 'Fictional Apprentice A', programme: 'Software', average: 58,
    upcoming: 1, overdue: 0, achieved: 1, certifications: 2, evidenced: 1, skills: 2 }],
  assessments: 2, average: 58, assignmentsUnavailable: false,
}

function open(path: string, options: { managers?: ManagerAdministration; managerProfile?: (id: string) => Promise<ApprenticeProgress> }) {
  render(<MemoryRouter initialEntries={[path]}><App source={{ kind: 'dataverse', workspace: {
    async getWorkspace() {
      return {
        kind: 'ready', identity: { fullName: 'Fictional User', firstName: 'Fictional' },
        administrator: options.managers ? async () => overview : undefined, managers: options.managers,
        manager: options.managerProfile ? async () => overview : undefined, managerProfile: options.managerProfile,
      }
    },
  } }} /></MemoryRouter>)
  return userEvent.setup()
}

describe('manager workspaces', () => {
  it('opens the certification drill-down through the scoped manager profile reader', async () => {
    const managerProfile = vi.fn().mockResolvedValue(makeDemoProgress('2026-12-07'))
    const user = open('/manager', { managerProfile })
    const table = await screen.findByRole('table', { name: 'Certification progress by apprentice' })
    await user.click(within(table).getByRole('link', { name: 'Fictional Apprentice A certifications' }))
    expect(await screen.findByRole('table', { name: 'Certifications' })).toBeTruthy()
    expect(managerProfile).toHaveBeenCalledWith('apprentice-a')
    expect(screen.queryByRole('button', { name: 'Add certification' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Record achievement' })).toBeNull()
  })
  it('filters and sorts the administrator directory, shows conflicts and opens an individual manager', async () => {
    const user = open('/admin/managers', { managers: { load: async () => directory } })
    const table = await screen.findByRole('table', { name: 'Manager directory' })
    expect(screen.getByRole('table', { name: 'Assignments needing review' })).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Unassigned apprentices' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Review assignment change' })).toBeNull()

    await user.click(within(table).getByRole('button', { name: 'Verified apprentices' }))
    expect(within(table).getAllByRole('rowheader')[0]?.textContent).toBe('Fictional Ben')
    await user.selectOptions(screen.getByLabelText('Assignment filter'), 'assigned')
    expect(within(table).queryByText('Fictional Ben')).toBeNull()
    await user.type(screen.getByRole('searchbox', { name: 'Search managers' }), 'Ada')
    await user.click(within(table).getByRole('link', { name: 'Fictional Ada' }))
    expect(await screen.findByRole('heading', { name: 'Fictional Ada' })).toBeTruthy()
    expect(within(screen.getByRole('table', { name: 'Verified apprentices' })).getByText('Fictional Apprentice A')).toBeTruthy()
  })

  it('requires confirmation and waits for verified access on a mocked write service', async () => {
    const prototype = HTMLDialogElement.prototype
    const methods = { showModal: true, close: false }
    const original = Object.fromEntries(Object.keys(methods).map((name) => [name, Object.getOwnPropertyDescriptor(prototype, name)]))
    for (const [name, open] of Object.entries(methods)) {
      Object.defineProperty(prototype, name, { configurable: true, value(this: HTMLDialogElement) { this.open = open } })
    }
    const change = vi.fn<NonNullable<ManagerAdministration['change']>>()
      .mockResolvedValueOnce({ kind: 'unverified' })
      .mockImplementation(async (command) => ({
        kind: 'verified', apprenticeId: command.apprenticeId, managerId: command.managerId, requestId: command.requestId,
      }))
    try {
      const user = open('/admin/managers', { managers: { load: async () => directory, change } })
      await user.selectOptions(await screen.findByLabelText('Apprentice'), 'apprentice-a')
      await user.selectOptions(screen.getByLabelText('Manager'), 'manager-b')
      await user.click(screen.getByRole('button', { name: 'Review assignment change' }))
      const dialog = screen.getByRole('dialog', { name: 'Confirm manager assignment change' })
      expect(within(dialog).getByText(/Remove APSI-managed read access/)).toBeTruthy()
      expect(within(dialog).getByText(/Grant APSI-managed read access/)).toBeTruthy()
      expect(change).not.toHaveBeenCalled()
      await user.click(within(dialog).getByRole('button', { name: 'Confirm change' }))
      expect((await within(dialog).findByRole('alert')).textContent).toContain('could not be verified')
      expect(screen.queryByText('The assignment change was verified.')).toBeNull()
      await user.click(within(dialog).getByRole('button', { name: 'Retry same request' }))
      expect(await screen.findByText('The assignment change was verified.')).toBeTruthy()
      expect(change.mock.calls[1]?.[0]).toEqual(change.mock.calls[0]?.[0])
    } finally {
      for (const [name, descriptor] of Object.entries(original)) {
        if (descriptor) Object.defineProperty(prototype, name, descriptor)
        else Reflect.deleteProperty(prototype, name)
      }
    }
  })

  it('opens a scoped manager drill-down with progress and no edit action', async () => {
    const demo = makeDemoProgress('2026-12-07')
    const managerProfile = vi.fn().mockResolvedValue({
      ...demo, apprentice: { ...demo.apprentice, fullName: 'Fictional Apprentice A' },
      academicRecords: [...demo.academicRecords, {
        id: 'mark-pending', apprenticeId: demo.apprentice.id, assessment: 'Fictional draft',
        module: 'Software', mark: null, markedOn: null,
      }],
    })
    const user = open('/manager', { managerProfile })
    const table = await screen.findByRole('table', { name: 'Apprentice directory' })
    await user.click(within(table).getByRole('link', { name: 'Fictional Apprentice A' }))
    expect(await screen.findByRole('heading', { name: 'Fictional Apprentice A' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Academic performance' }).textContent).toContain('1 assessment has no recorded mark')
    const assessments = screen.getByRole('table', { name: 'Assessment records' })
    expect(within(assessments).getByRole('row', { name: /Fictional draft.*Unmarked/ })).toBeTruthy()
    expect(within(assessments).queryByRole('link')).toBeNull()
    expect(screen.getByRole('table', { name: 'Open milestones' })).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Progress reviews' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Edit apprentice' })).toBeNull()
    expect(managerProfile).toHaveBeenCalledExactlyOnceWith('apprentice-a')
  })

  it('denies direct access to the administrator manager directory to a manager', async () => {
    open('/admin/managers', { managerProfile: vi.fn() })
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy()
  })
})
