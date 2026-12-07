import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { formatDate } from '../utils/dates'
import { reviewMetrics, reviewOutcomes, reviewState, reviewStates } from '../utils/reviews'
import type { ReviewAdministration, ReviewApprentice, ReviewDetails } from '../services/reviewAdministration'
import { Panel } from './Panel'
import { RecordTable } from './RecordTable'
import { ScheduleCalendar } from './ScheduleCalendar'
import { Status } from './Status'
import { ReviewProgressSummary } from './ReviewProgressSummary'

const clear = { search: '', apprentice: '', manager: '', status: '', from: '', to: '' }
const day = (value?: string | null) => value ? <time dateTime={value}>{formatDate(value)}</time> : 'Not recorded'
type Row = ReviewDetails & { apprenticeName?: string; state: ReturnType<typeof reviewState> }
type SortKey = 'title' | 'apprenticeName' | 'reviewer' | 'scheduledOn' | 'completedOn' | 'state'
export type ReviewEditorAction = 'edit' | 'reschedule' | 'complete'

export function ReviewsWorkspace({ records, today, apprentices, administrator, manager, readProgress, onEdit }: {
  records: readonly ReviewDetails[]
  today: string
  apprentices?: readonly ReviewApprentice[]
  administrator?: boolean
  manager?: boolean
  readProgress?: ReviewAdministration['readProgress']
  onEdit?: (row: ReviewDetails, action: ReviewEditorAction) => void
}) {
  const [filters, setFilters] = useState(clear)
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [selectedId, setSelectedId] = useState<string>()
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: 'scheduledOn', ascending: true })
  const heading = useRef<HTMLHeadingElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const viewControls = useRef<HTMLDivElement>(null)
  const profiles = new Map(apprentices?.map(row => [row.id, row]))
  const managers = [...new Map(apprentices?.flatMap(row => row.managers ?? []).map(item => [item.id, item])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))
  const summary = reviewMetrics(records, today)
  const selected = records.find(row => row.id === selectedId)
  const term = filters.search.trim().toLocaleLowerCase('en-GB')
  const invalidDateRange = Boolean(filters.from && filters.to && filters.to < filters.from)
  const rows = records.map(row => ({ ...row, apprenticeName: profiles.get(row.apprenticeId)?.name, state: reviewState(row, today) }))
    .filter(row => !invalidDateRange && `${row.title} ${row.reviewer} ${row.apprenticeName ?? ''}`.toLocaleLowerCase('en-GB').includes(term)
      && (!filters.apprentice || filters.apprentice === row.apprenticeId)
      && (!filters.manager || profiles.get(row.apprenticeId)?.managers?.some(item => item.id === filters.manager))
      && (!filters.status || filters.status === row.state)
      && (!filters.from || Boolean(row.scheduledOn && row.scheduledOn >= filters.from))
      && (!filters.to || Boolean(row.scheduledOn && row.scheduledOn <= filters.to)))
    .sort((a, b) => {
      const left = a[sort.key], right = b[sort.key]
      if (!left) return right ? 1 : 0
      if (!right) return -1
      return left.localeCompare(right, 'en-GB') * (sort.ascending ? 1 : -1)
    })
  const agenda = rows.filter(row => row.state === 'Upcoming' || row.state === 'Due today')
    .sort((a, b) => (a.scheduledOn ?? '').localeCompare(b.scheduledOn ?? ''))
  const history = rows.filter(row => row.state === 'Completed')
    .sort((a, b) => (b.completedOn ?? b.scheduledOn ?? '').localeCompare(a.completedOn ?? a.scheduledOn ?? ''))
  const set = (key: keyof typeof clear, value: string) => setFilters(previous => ({ ...previous, [key]: value }))
  const sortBy = (key: SortKey) => ({
    direction: sort.key === key ? (sort.ascending ? 'ascending' : 'descending') as 'ascending' | 'descending' : undefined,
    onClick: () => setSort(previous => ({ key, ascending: previous.key !== key || !previous.ascending })),
  })
  useEffect(() => { if (selectedId) heading.current?.focus() }, [selectedId])

  function open(id: string, button: HTMLButtonElement) {
    trigger.current = button
    if (id === selectedId) heading.current?.focus()
    setSelectedId(id)
  }

  function details(row: Row, event: MouseEvent<HTMLButtonElement>) {
    open(row.id, event.currentTarget)
  }

  return <div className="page-stack">
    <Panel title="Review summary">
      <dl className="profile-details">
        <div><dt>Total reviews</dt><dd>{summary.total}</dd></div>
        <div><dt>Upcoming</dt><dd>{summary.upcoming}</dd></div>
        <div><dt>Due today</dt><dd>{summary.dueToday}</dd></div>
        <div><dt>Overdue</dt><dd>{summary.overdue}</dd></div>
        <div><dt>Completed</dt><dd>{summary.completed}</dd></div>
        <div><dt>Follow-up required</dt><dd>{summary.followUp}</dd></div>
        <div><dt>Completion rate</dt><dd>{summary.rate === null ? '—' : `${summary.rate}%`}</dd></div>
        {summary.missing > 0 && <div><dt>No scheduled date</dt><dd>{summary.missing}</dd></div>}
      </dl>
      {summary.followUp > 0 && <p className="empty-copy">Follow-up counts reflect recorded outcomes. Follow-up completion is unavailable.</p>}
    </Panel>
    <Panel title="Review schedule">
      <div className="filter-bar">
        <label>Search reviews<input type="search" value={filters.search} onChange={e => set('search', e.target.value)} /></label>
        {apprentices && apprentices.length > 1 && <label>Apprentice<select value={filters.apprentice} onChange={e => set('apprentice', e.target.value)}>
          <option value="">All apprentices</option>{apprentices.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>}
        {administrator && <label>Manager<select value={filters.manager} onChange={e => set('manager', e.target.value)} disabled={!managers.length}>
          <option value="">{managers.length ? 'All verified managers' : 'No verified managers available'}</option>
          {managers.map(item => <option key={item.id} value={item.id}>
            {item.name}{managers.some(other => other.id !== item.id && other.name === item.name) ? ` (${item.id.slice(-8)})` : ''}
          </option>)}
        </select></label>}
        <label>Review status<select value={filters.status} onChange={e => set('status', e.target.value)}>
          <option value="">All statuses</option>{reviewStates.map(state => <option key={state}>{state}</option>)}
        </select></label>
        <label>Scheduled from<input type="date" value={filters.from} onChange={e => set('from', e.target.value)} /></label>
        <label>Scheduled through<input type="date" value={filters.to} onChange={e => set('to', e.target.value)} /></label>
        <button type="button" className="secondary-button" onClick={() => setFilters(clear)}>Clear filters</button>
      </div>
      {invalidDateRange && <p className="field-error" role="alert">The end date must be on or after the start date.</p>}
      <div className="admin-actions" role="group" aria-label="Review view" ref={viewControls}>
        <button type="button" className="secondary-button" aria-pressed={view === 'list'} onClick={() => setView('list')}>List view</button>
        <button type="button" className="secondary-button" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Calendar view</button>
      </div>
      {view === 'calendar' ? <ScheduleCalendar records={rows} today={today} onDetails={open} getDate={row => row.scheduledOn}
        renderStatus={row => <ReviewStatus state={row.state} />} singular="review" plural="reviews" dateKey="Reviews scheduled on this date" />
        : <RecordTable<Row> label="Progress reviews" rows={rows} columns={[
          { title: 'Review', sort: sortBy('title'), cell: row => <button type="button" className="text-link" onClick={event => details(row, event)}>{row.title}</button> },
          ...(apprentices ? [{ title: 'Apprentice', sort: sortBy('apprenticeName'), cell: (row: Row) => manager
            ? <Link className="text-link" to={`/manager/apprentices/${row.apprenticeId}/reviews`}>{row.apprenticeName ?? 'Apprentice reviews'}</Link>
            : row.apprenticeName ?? 'Unavailable' }] : []),
          { title: 'Reviewer', sort: sortBy('reviewer'), cell: row => row.reviewer || 'Not recorded' },
          { title: 'Scheduled date', sort: sortBy('scheduledOn'), cell: row => day(row.scheduledOn) },
          { title: 'Completed on', sort: sortBy('completedOn'), cell: row => day(row.completedOn) },
          { title: 'Status', sort: sortBy('state'), cell: row => <ReviewStatus state={row.state} /> },
        ]} empty={records.length ? 'No reviews match these filters.' : 'No progress reviews have been recorded.'} />}
    </Panel>
    {selected && <>
      <Panel title={selected.title} headingRef={heading}>
        <dl className="profile-details">
          {apprentices && <div><dt>Apprentice</dt><dd>{profiles.get(selected.apprenticeId)?.name ?? 'Unavailable'}</dd></div>}
          <div><dt>Reviewer</dt><dd>{selected.reviewer || 'Not recorded'}</dd></div>
          <div><dt>Status</dt><dd><ReviewStatus state={reviewState(selected, today)} /></dd></div>
          <div><dt>Scheduled on</dt><dd>{day(selected.scheduledOn)}</dd></div>
          <div><dt>Completed on</dt><dd>{day(selected.completedOn)}</dd></div>
          <div><dt>Outcome</dt><dd>{selected.outcome ? reviewOutcomes[selected.outcome] : 'Not recorded'}</dd></div>
          <div><dt>Proposed next review</dt><dd>{day(selected.nextReviewOn)}</dd></div>
        </dl>
        <div className="admin-actions">
          {onEdit && selected.active && selected.revision && selected.status === 'scheduled' && <>
            <button type="button" className="secondary-button" onClick={() => onEdit(selected, administrator ? 'edit' : 'reschedule')}>
              {administrator ? 'Edit review' : 'Reschedule review'}
            </button>
            <button type="button" className="primary-button" onClick={() => onEdit(selected, 'complete')}>Complete review</button>
          </>}
          <button type="button" className="secondary-button" onClick={() => {
            setSelectedId(undefined)
            if (trigger.current?.isConnected) trigger.current.focus()
            else viewControls.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
          }}>Close review details</button>
        </div>
      </Panel>
      {readProgress && <ReviewProgressSummary key={selected.apprenticeId} apprenticeId={selected.apprenticeId} read={readProgress} today={today} />}
    </>}
    <Panel title="Upcoming review agenda">
      {agenda.length ? <ul className="record-list">{agenda.map(row => <li className="record-row" key={row.id}>
        <div className="record-copy"><button className="text-link" type="button" onClick={event => details(row, event)}>{row.title}</button>
          <p>{day(row.scheduledOn)}{row.apprenticeName && ` · ${row.apprenticeName}`}</p></div>
        <ReviewStatus state={row.state} />
      </li>)}</ul> : <p className="empty-copy">No upcoming reviews match these filters.</p>}
    </Panel>
    <Panel title="Previous reviews">
      {history.length ? <ul className="record-list">{history.map(row => <li className="record-row" key={row.id}>
        <div className="record-copy"><button className="text-link" type="button" onClick={event => details(row, event)}>{row.title}</button>
          <p>{row.completedOn ? <>Completed on {day(row.completedOn)}</> : 'Completion date not recorded'}</p></div>
        <Status tone={row.outcome === 'follow-up' ? 'amber' : 'neutral'}>{row.outcome ? reviewOutcomes[row.outcome] : 'Outcome not recorded'}</Status>
      </li>)}</ul> : <p className="empty-copy">No completed reviews match these filters.</p>}
    </Panel>
  </div>
}

function ReviewStatus({ state }: { state: ReturnType<typeof reviewState> }) {
  return <Status tone={state === 'Completed' ? 'green' : state === 'Overdue' ? 'red' : state === 'Due today' ? 'amber' : 'neutral'}>{state}</Status>
}
