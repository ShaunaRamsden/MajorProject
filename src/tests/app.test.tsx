import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { makeDemoProgress } from '../mock/progress'
import type { ProgressResult, ProgressService } from '../services/progressService'
import type { CohortOverview, WorkspaceService } from "../services/workspaceService"

const today = '2026-12-05'
const ready: ProgressResult = { kind: 'ready', progress: makeDemoProgress(today), today }
const demo: ProgressService = { async getCurrentProgress() { return ready } }

function open(path = '/', service = demo) {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={[path]}><App source={{ kind: "synthetic", progress: service }} /></MemoryRouter>)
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
  const identity = { fullName: 'Test Administrator', firstName: 'Test' }
  const overview: CohortOverview = {
    assessments: 2, average: 58, assignmentsUnavailable: false,
    apprentices: [{
      id: 'fixture', name: 'Example Apprentice', programme: 'Software Engineering',
      average: 58, upcoming: 2, overdue: 1, achieved: 1, certifications: 3,
      evidenced: 1, skills: 2, managers: ['Test Manager'],
    }],
  }

  function openDataverse(getWorkspace: WorkspaceService['getWorkspace'], path = '/') {
    render(<MemoryRouter initialEntries={[path]}><App source={{ kind: 'dataverse', workspace: { getWorkspace } }} /></MemoryRouter>)
  }

  it('opens the manager workspace without an apprentice profile', async () => {
    openDataverse(async () => ({ kind: 'ready', identity, manager: async () => overview }))
    expect(await screen.findByText('Manager dashboard', { selector: '.welcome p' })).toBeTruthy()
    expect(screen.getByRole('rowheader', { name: 'Example Apprentice' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'APSI administration' })).toBeNull()
  })

  it('prioritises administration and offers navigation to other authorised workspaces', async () => {
    const user = userEvent.setup()
    openDataverse(async () => ({
      kind: 'ready', identity, administrator: async () => overview, manager: async () => overview, personal: demo,
    }))
    expect(await screen.findByText('Administrator dashboard', { selector: '.welcome p' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Welcome back, Test' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Test Administrator' }).textContent).toBe('TA')
    expect(screen.getByText('Dataverse', { selector: '.demo-label' })).toBeTruthy()
    expect(screen.queryByText('Demo data')).toBeNull()
    expect(screen.getByText('Test Manager')).toBeTruthy()
    const cohort = screen.getByRole('region', { name: 'Apprentice cohort at a glance' })
    expect(within(cohort).getByText('58%')).toBeTruthy()
    expect(within(cohort).getByText('Across 2 marked assessments')).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'My dashboard' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back, Test' })).toBeTruthy()
    expect(screen.queryByText('Welcome back, Alex')).toBeNull()
    expect(await screen.findByRole('region', { name: 'Apprenticeship at a glance' })).toBeTruthy()
  })

  it('routes an individual apprentice to their own workspace', async () => {
    openDataverse(async () => ({ kind: 'ready', identity, personal: demo }))
    expect(await screen.findByRole('region', { name: 'Apprenticeship at a glance' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'My dashboard', current: 'page' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Manager dashboard' })).toBeNull()
  })

  it('shows no live indicator before a Dataverse connection and denies unauthorised callers', async () => {
    openDataverse(async () => ({ kind: 'denied' }))
    expect(screen.queryByText('Dataverse', { selector: '.demo-label' })).toBeNull()
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy()
    expect(screen.queryByText('Dataverse', { selector: '.demo-label' })).toBeNull()
    expect(screen.queryByText('Demo data')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('rejects a direct administrator route without the required capability', async () => {
    openDataverse(async () => ({ kind: 'ready', identity, personal: demo }), '/admin')
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'APSI administration' })).toBeNull()
  })

  it('shows an empty administrator cohort without requiring an apprentice profile', async () => {
    openDataverse(async () => ({
      kind: 'ready', identity, administrator: async () => ({ ...overview, apprentices: [], average: null, assessments: 0 }),
    }))
    expect(await screen.findByText('No apprentice profiles are available.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Welcome back, Test' })).toBeTruthy()
  })

  it('retries a failed live workspace read without falling back to the demo', async () => {
    const getWorkspace = vi.fn<WorkspaceService['getWorkspace']>()
      .mockRejectedValueOnce(new Error('Unreachable'))
      .mockResolvedValueOnce({ kind: 'ready', identity, administrator: async () => overview })
    const user = userEvent.setup()
    openDataverse(getWorkspace)
    expect(await screen.findByRole('heading', { name: 'Workspace unavailable' })).toBeTruthy()
    expect(screen.queryByText('Dataverse', { selector: '.demo-label' })).toBeNull()
    expect(screen.queryByText('Demo data')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back, Test' })).toBeTruthy()
  })
})
