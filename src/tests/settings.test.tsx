import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import App from '../App'
import { createPreferenceScope, preferenceStorageKey } from '../services/preferences'
import { makeDemoProgress } from '../mock/progress'
import type { SignedInProfile, WorkspaceResult, WorkspaceService } from '../services/workspaceService'

const today = '2026-12-13'
const progress = makeDemoProgress(today)
const personal = { async getCurrentProgress() { return { kind: 'ready' as const, progress, today } } }
const overview = async () => ({ apprentices: [], assessments: 0, average: null, assignmentsUnavailable: false })
const identity = { fullName: 'Example Learner', firstName: 'Example', workAccount: 'learner@example.invalid',
  preferenceScope: 'fictional-test-scope-a' }

function workspace(profile: SignedInProfile = identity, capabilities: Partial<Extract<WorkspaceResult, { kind: 'ready' }>> = {}): WorkspaceService {
  return { async getWorkspace() { return { kind: 'ready', identity: profile, personal, ...capabilities } } }
}

function open(service?: WorkspaceService, path = '/settings') {
  const user = userEvent.setup()
  const element = (next?: WorkspaceService) => <MemoryRouter initialEntries={[path]}><App source={next
    ? { kind: 'dataverse', workspace: next } : { kind: 'synthetic', progress: personal }} /></MemoryRouter>
  const view = render(element(service))
  return { user, view, replace: (next: WorkspaceService) => view.rerender(element(next)) }
}

const shell = () => document.querySelector('.app-shell')!
const theme = () => shell().getAttribute('data-theme')

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe('settings and account', () => {
  it('shows the authenticated profile, scoped role, data connection and Microsoft identity', async () => {
    open(workspace())
    const account = await screen.findByRole('region', { name: 'Account' })
    expect(within(account).getByText('Example Learner')).toBeTruthy()
    expect(within(account).getByRole('img', { name: 'Example Learner' }).textContent).toBe('EL')
    expect(within(account).getByText('learner@example.invalid')).toBeTruthy()
    expect(within(account).getByText('Apprentice')).toBeTruthy()
    expect(within(account).getByText('Microsoft Entra ID')).toBeTruthy()
    expect(within(account).getByText('Connected to Dataverse')).toBeTruthy()
  })

  it('reuses the verified account photo callback and falls back to initials on image error', async () => {
    const photo = vi.fn(async () => new Blob(['fictional'], { type: 'image/png' }))
    vi.stubGlobal('URL', Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:fictional-photo', revokeObjectURL: vi.fn(),
    }))
    open(workspace({ ...identity, loadPhoto: photo }))
    const account = await screen.findByRole('region', { name: 'Account' })
    const avatar = within(account).getByRole('img', { name: identity.fullName })
    const image = await within(avatar).findByAltText('')
    expect(photo).toHaveBeenCalled()
    fireEvent.error(image)
    expect(avatar.textContent).toBe('EL')
  })

  it('preserves the link to the existing personal profile and write gate', async () => {
    const { user } = open(workspace())
    const account = await screen.findByRole('region', { name: 'Account' })
    await user.click(within(account).getByRole('link', { name: 'My profile and submissions' }))
    expect(await screen.findByRole('heading', { name: 'My profile and submissions' })).toBeTruthy()
    expect(screen.getByText('Online submissions and profile changes are awaiting Dataverse verification.')).toBeTruthy()
  })

  it('renders the manager role and restricts escalation settings to applicable accounts', async () => {
    open(workspace(identity, { manager: overview, personal: undefined }))
    const account = await screen.findByRole('region', { name: 'Account' })
    expect(within(account).getByText('Manager')).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Manager escalations' })).toBeTruthy()
    expect(screen.queryByRole('checkbox', { name: 'Upcoming deadlines' })).toBeNull()
  })
})

describe('browser preferences', () => {
  it('persists changes and shares the same theme between the header and Settings', async () => {
    const service = workspace()
    const { user, view } = open(service)
    const selection = await screen.findByRole('combobox', { name: 'Theme' })
    await user.selectOptions(selection, 'dark')
    expect(theme()).toBe('dark')
    await user.click(screen.getByRole('button', { name: 'Dark mode' }))
    expect((selection as HTMLSelectElement).value).toBe('light')
    await user.selectOptions(selection, 'dark')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Display density' }), 'compact')
    await user.click(screen.getByRole('checkbox', { name: 'Reduce motion' }))
    view.unmount()
    open(service)
    await screen.findByRole('heading', { name: 'Settings', level: 1 })
    expect(theme()).toBe('dark')
    expect(shell().getAttribute('data-density')).toBe('compact')
    expect(shell().hasAttribute('data-reduce-motion')).toBe(true)
  })

  it('responds to system theme changes and keeps explicit overrides', async () => {
    const system = new EventTarget()
    let dark = false
    vi.stubGlobal('matchMedia', () => Object.assign(system, { matches: dark }))
    const { user } = open(workspace())
    const select = await screen.findByRole('combobox', { name: 'Theme' })
    expect(theme()).toBe('light')
    act(() => { dark = true; system.dispatchEvent(new Event('change')) })
    expect(theme()).toBe('dark')
    await user.selectOptions(select, 'light')
    act(() => { dark = false; system.dispatchEvent(new Event('change')) })
    act(() => { dark = true; system.dispatchEvent(new Event('change')) })
    expect(theme()).toBe('light')
    await user.selectOptions(select, 'system')
    expect(theme()).toBe('dark')
  })

  it('isolates preferences on account switch, even for matching display names and a shared browser', async () => {
    const first = workspace()
    const second = workspace({ ...identity, workAccount: 'second@example.invalid', preferenceScope: 'fictional-test-scope-b' })
    const { user, replace } = open(first)
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Theme' }), 'dark')
    await user.click(screen.getByRole('checkbox', { name: 'Upcoming deadlines' }))
    replace(second)
    expect(screen.queryByText('learner@example.invalid')).toBeNull()
    await screen.findByText('second@example.invalid')
    expect((screen.getByRole('combobox', { name: 'Theme' }) as HTMLSelectElement).value).toBe('system')
    expect((screen.getByRole('checkbox', { name: 'Upcoming deadlines' }) as HTMLInputElement).checked).toBe(false)
    replace(first)
    await screen.findByText('learner@example.invalid')
    expect(theme()).toBe('dark')
    expect((screen.getByRole('checkbox', { name: 'Upcoming deadlines' }) as HTMLInputElement).checked).toBe(true)
  })

  it('derives an opaque scope for the verified caller and host account', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const first = await createPreferenceScope('fictional-dataverse-user', 'fictional-host-a')
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    expect(await createPreferenceScope('fictional-dataverse-user', 'FICTIONAL-HOST-A')).toBe(first)
    expect(await createPreferenceScope('fictional-dataverse-user', 'fictional-host-b')).not.toBe(first)
    expect(await createPreferenceScope('another-fictional-user', 'fictional-host-a')).not.toBe(first)
  })

  it('ignores the previous shared theme key and recovers from invalid JSON', async () => {
    localStorage.setItem('apsi-theme', 'dark')
    localStorage.setItem(preferenceStorageKey(identity.preferenceScope), '{malformed')
    open(workspace())
    const select = await screen.findByRole('combobox', { name: 'Theme' })
    expect((select as HTMLSelectElement).value).toBe('system')
    expect(theme()).toBe('light')
    expect(screen.getByText('Changes are saved in this browser.')).toBeTruthy()
  })

  it('works for a visit without a verified scope and never writes a shared key', async () => {
    const { user } = open(workspace({ ...identity, preferenceScope: undefined }))
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Theme' }), 'dark')
    expect(theme()).toBe('dark')
    expect(screen.getByText('Browser saving is unavailable. Changes apply to this visit only.')).toBeTruthy()
    expect(localStorage.length).toBe(0)
  })

  it('validates category-specific lead times, persists changes and resets to defaults', async () => {
    localStorage.setItem(preferenceStorageKey(identity.preferenceScope), JSON.stringify({
      theme: 'blue', density: 123, reduceMotion: 'yes', notifications: {
        deadline: { enabled: 'yes', leadDays: 30 },
        certificationExpiry: { enabled: true, leadDays: 14 },
      },
    }))
    const { user } = open(workspace())
    const lead = await screen.findByRole('combobox', { name: /lead time for upcoming deadlines/i }) as HTMLSelectElement
    const expiry = screen.getByRole('combobox', { name: /lead time for certification expiry/i }) as HTMLSelectElement
    const enabled = screen.getByRole('checkbox', { name: 'Upcoming deadlines' }) as HTMLInputElement
    expect(lead.value).toBe('3')
    expect(expiry.value).toBe('14')
    expect(enabled.checked).toBe(false)
    expect(screen.queryByRole('checkbox', { name: 'Manager escalations' })).toBeNull()
    await user.click(enabled)
    await user.selectOptions(lead, '7')
    await user.selectOptions(expiry, '30')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Theme' }), 'dark')
    expect(JSON.parse(localStorage.getItem(preferenceStorageKey(identity.preferenceScope))!).notifications.deadline)
      .toEqual({ enabled: true, leadDays: 7 })
    await user.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    expect(lead.value).toBe('3')
    expect(expiry.value).toBe('30')
    expect(enabled.checked).toBe(false)
    expect((screen.getByRole('combobox', { name: 'Theme' }) as HTMLSelectElement).value).toBe('system')
  })
})

describe('administrator diagnostics', () => {
  it.each(['apprentice', 'manager'] as const)('declines direct diagnostic access for a %s', async role => {
    open(workspace(identity, role === 'manager' ? { manager: overview, personal: undefined } : {}), '/admin/settings')
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy()
    expect(screen.queryByText('Last successful workspace access check')).toBeNull()
  })

  it('shows version, successful access retrieval and unavailable provisioning without internal metadata', async () => {
    const supplied = { ...identity, sessionToken: 'fictional-secret-token', tenantId: 'fictional-tenant-id',
      userId: 'fictional-internal-user', preferenceScope: 'fictional-opaque-scope' }
    open(workspace(supplied, { administrator: overview, personal: undefined }), '/admin/settings')
    const info = await screen.findByRole('region', { name: 'Application information' })
    expect(within(info).getByText('0.1.0')).toBeTruthy()
    expect(within(info).getByText(/\(UK time\)/).getAttribute('datetime')).toBeTruthy()
    expect(within(info).getByText('Read-only workspace')).toBeTruthy()
    expect(screen.getByText('Secure provisioning services are unavailable in this workspace.')).toBeTruthy()
    expect(screen.getByText('Apprentice self-service writes await native Dataverse verification.')).toBeTruthy()
    for (const excluded of [supplied.sessionToken, supplied.tenantId, supplied.userId, supplied.preferenceScope]) {
      expect(document.body.innerHTML).not.toContain(excluded)
    }
  })
})
