import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { makeDemoProgress } from '../mock/progress'
import type { ProgressResult, ProgressService } from '../services/progressService'

const today = '2026-12-05'
const ready: ProgressResult = { kind: 'ready', progress: makeDemoProgress(today), today }
const demo: ProgressService = { async getCurrentProgress() { return ready } }

function open(path = '/', service = demo) {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={[path]}><App service={service} /></MemoryRouter>)
  return user
}

describe('navigation and core pages', () => {
  it('shows derived progress and links to academic records with working search', async () => {
    const user = open()
    await screen.findByRole('heading', { name: 'Welcome back, Alex' })
    const summary = screen.getByRole('region', { name: 'Apprenticeship at a glance' })
    expect(within(summary).getByText('72%')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Deadlines & milestones' })).getByText('Overdue')).toBeTruthy()

    await user.click(within(summary).getByRole('link', { name: /Average mark/ }))
    expect(screen.getByRole('heading', { name: 'Academic progress', level: 1 })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('main'))
    expect(screen.getByRole('link', { name: 'Academic progress', current: 'page' })).toBeTruthy()

    await user.type(screen.getByRole('searchbox', { name: 'Search assessments' }), 'design portfolio')
    const table = screen.getByRole('table', { name: 'Assessment records' })
    expect(within(table).getAllByRole('row')).toHaveLength(2)
    expect(within(table).getByRole('rowheader', { name: 'Design portfolio' })).toBeTruthy()

    await user.type(screen.getByRole('searchbox'), 'xxx')
    expect(screen.getByRole('status').textContent).toBe('No assessments match your search.')
  })

  it('filters deadlines by status and shows the due date and overdue text', async () => {
    const user = open('/deadlines')
    const filter = await screen.findByRole('combobox', { name: 'Filter by status' })
    await user.selectOptions(filter, 'Overdue')
    const table = screen.getByRole('table', { name: 'Milestones' })
    expect(within(table).getAllByRole('row')).toHaveLength(2)
    expect(within(table).getByRole('rowheader', { name: 'Submit sprint evidence' })).toBeTruthy()
    expect(within(table).getByText('2 Dec 2026')).toBeTruthy()
    expect(within(table).getByText('Overdue')).toBeTruthy()
  })

  it.each([
    ['/certifications', 'Certifications'],
    ['/skills', 'Skills & KSBs'],
    ['/reviews', 'Progress reviews'],
    ['/manager', 'Manager dashboard'],
    ['/analytics', 'Analytics & reporting'],
    ['/settings', 'Settings'],
    ['/missing', 'Page not found'],
  ])('renders the %s route', async (path, title) => {
    open(path)
    expect(await screen.findByRole('heading', { name: title, level: 1 })).toBeTruthy()
  })

  it('keeps accessible names on navigation links when the sidebar collapses', async () => {
    const user = open()
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(screen.getByRole('button', { name: 'Expand sidebar' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Dashboard', current: 'page' })).toBeTruthy()
  })
})

describe('data states', () => {
  it('shows loading while the data source is pending', () => {
    open('/', { getCurrentProgress: () => new Promise(() => {}) })
    expect(screen.getByRole('status').textContent).toContain('Loading your progress')
  })

  it.each([
    ['empty', 'No progress records'],
    ['denied', 'Access unavailable'],
  ] as const)('renders the %s service outcome', async (kind, title) => {
    open('/', { async getCurrentProgress() { return { kind } } })
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy()
  })

  it('retries a failed read without exposing internal error details', async () => {
    const getCurrentProgress = vi.fn<ProgressService['getCurrentProgress']>()
      .mockRejectedValueOnce(new Error('internal details'))
      .mockResolvedValueOnce(ready)
    const user = open('/', { getCurrentProgress })

    expect((await screen.findByRole('alert')).textContent).toContain('Progress unavailable')
    expect(screen.queryByText('internal details')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back, Alex' })).toBeTruthy()
    expect(getCurrentProgress).toHaveBeenCalledTimes(2)
  })
})

describe('Dataverse workspace navigation', () => {
  const noApprentice: ProgressService = { async getCurrentProgress() { return { kind: 'empty' } } }
  const sharedProfile = { id: 'fictional', name: 'Example Apprentice', programme: 'Software Engineering' }

  it('opens the manager workspace for a caller with a shared profile and no own profile', async () => {
    render(<MemoryRouter><App service={noApprentice} dataSource="dataverse" workspaceService={{
      async getWorkspace() {
        return { kind: 'ready', apprentices: [sharedProfile], canAdminister: false, adminCheckFailed: false }
      },
    }} /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Manager dashboard', level: 1 })).toBeTruthy()
    expect(screen.getByRole('rowheader', { name: sharedProfile.name })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'APSI administration' })).toBeNull()
  })

  it('opens administration independently of an apprentice profile or shared records', async () => {
    render(<MemoryRouter><App service={noApprentice} dataSource="dataverse" workspaceService={{
      async getWorkspace() {
        return { kind: 'ready', apprentices: [], canAdminister: true, adminCheckFailed: false }
      },
    }} /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'APSI administration', level: 1 })).toBeTruthy()
    expect(screen.getByText('No apprentice profiles are available.')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Manager dashboard' })).toBeNull()
  })

  it('rejects a direct workspace route without evidence of access', async () => {
    render(<MemoryRouter initialEntries={['/admin']}><App service={demo} dataSource="dataverse" workspaceService={{
      async getWorkspace() {
        return { kind: 'ready', apprentices: [], canAdminister: false, adminCheckFailed: false }
      },
    }} /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Access unavailable' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'APSI administration' })).toBeNull()
  })
})
