import { useEffect, useRef, useState } from 'react'
import { formatDate } from '../utils/dates'
import { milestoneStatus, milestoneSummary } from '../utils/milestones'
import { milestoneCategories } from '../utils/milestoneForm'
import type { MilestoneDetails } from '../services/milestoneAdministration'
import { Panel } from './Panel'
import { RecordTable } from './RecordTable'
import { MilestoneStatus, Status } from './Status'
import { MilestoneCalendar } from './MilestoneCalendar'

const clear = { search: '', apprentice: '', category: '', status: '', from: '', to: '' }
const statuses = ['Upcoming', 'Due today', 'Overdue', 'Complete', 'No due date'] as const
type Sort = 'title' | 'apprenticeName' | 'category' | 'dueOn' | 'status' | 'completedOn'
const displayDay = (day: string | null) => day ? <time dateTime={day}>{formatDate(day)}</time> : '—'

export function MilestoneWorkspace({ records, today, apprentices, onEdit }: {
  records: readonly MilestoneDetails[]; today: string; apprentices?: readonly { id: string; name: string }[]
  onEdit?: (row: MilestoneDetails, complete?: boolean) => void
}) {
  const [filters, setFilters] = useState(clear)
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [sort, setSort] = useState<{ field: Sort; ascending: boolean }>({ field: 'dueOn', ascending: true })
  const [selectedId, setSelectedId] = useState<string>()
  const detailsHeading = useRef<HTMLHeadingElement>(null)
  const detailsTrigger = useRef<HTMLButtonElement>(null)
  const viewControls = useRef<HTMLDivElement>(null)
  const names = new Map(apprentices?.map(row => [row.id, row.name]))
  const summary = milestoneSummary(records, today)
  const selected = records.find(row => row.id === selectedId)
  useEffect(() => {
    if (selectedId) detailsHeading.current?.focus()
  }, [selectedId])
  function openDetails(id: string, trigger: HTMLButtonElement) {
    detailsTrigger.current = trigger
    if (id === selectedId) detailsHeading.current?.focus()
    setSelectedId(id)
  }
  function closeDetails() {
    setSelectedId(undefined)
    if (detailsTrigger.current?.isConnected) detailsTrigger.current.focus()
    else viewControls.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()
  }
  const query = filters.search.trim().toLocaleLowerCase('en-GB')
  const badRange = Boolean(filters.from && filters.to && filters.from > filters.to)
  const rows = records.map(row => ({ ...row, status: milestoneStatus(row, today), apprenticeName: names.get(row.apprenticeId) ?? null }))
    .filter(row => !badRange && `${row.title} ${row.description ?? ''} ${row.apprenticeName ?? ''}`.toLocaleLowerCase('en-GB').includes(query)
      && (!filters.apprentice || row.apprenticeId === filters.apprentice) && (!filters.category || row.category === filters.category)
      && (!filters.status || row.status === filters.status) && (!filters.from || Boolean(row.dueOn && row.dueOn >= filters.from))
      && (!filters.to || Boolean(row.dueOn && row.dueOn <= filters.to)))
    .sort((first, second) => {
      const a = first[sort.field], b = second[sort.field]
      if (a === null) return b === null ? 0 : 1
      if (b === null) return -1
      return a.localeCompare(b, 'en-GB') * (sort.ascending ? 1 : -1)
    })
  const agenda = rows.filter(row => row.status === 'Due today' || row.status === 'Upcoming')
    .sort((first, second) => (first.dueOn ?? '').localeCompare(second.dueOn ?? ''))
  const set = (key: keyof typeof clear, value: string) => setFilters(previous => ({ ...previous, [key]: value }))
  const sortBy = (field: Sort) => ({
    direction: sort.field === field ? (sort.ascending ? 'ascending' : 'descending') as 'ascending' | 'descending' : undefined,
    onClick: () => setSort(previous => ({ field, ascending: field !== previous.field || !previous.ascending })),
  })

  return <div className="page-stack">
    <Panel title="Milestone summary" description="Due this week counts incomplete milestones from Monday to Sunday, including overdue milestones in that week.">
      <dl className="profile-details">
        <div><dt>Total milestones</dt><dd>{summary.total}</dd></div>
        <div><dt>Upcoming</dt><dd>{summary.upcoming}</dd></div>
        <div><dt>Overdue</dt><dd>{summary.overdue}</dd></div>
        <div><dt>Due today</dt><dd>{summary.dueToday}</dd></div>
        <div><dt>Due this week</dt><dd>{summary.dueThisWeek}</dd></div>
        <div><dt>Completed</dt><dd>{summary.completed}</dd></div>
        <div><dt>Completion rate</dt><dd>{summary.completionRate === null ? '—' : `${summary.completionRate}%`}</dd></div>
      </dl>
    </Panel>
    <Panel title="Milestones">
      <div className="filter-bar">
        <label>Search milestones<input type="search" value={filters.search} onChange={e => set('search', e.target.value)} /></label>
        {apprentices && <label>Apprentice<select value={filters.apprentice} onChange={e => set('apprentice', e.target.value)}>
          <option value="">All apprentices</option>
          {apprentices.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>}
        <label>Category<select value={filters.category} onChange={e => set('category', e.target.value)}>
          <option value="">All categories</option>
          {milestoneCategories.map(category => <option key={category}>{category}</option>)}
        </select></label>
        <label>Filter by status<select value={filters.status} onChange={e => set('status', e.target.value)}>
          <option value="">All statuses</option>
          {statuses.map(status => <option key={status}>{status}</option>)}
        </select></label>
        <label>Due from<input type="date" value={filters.from} onChange={e => set('from', e.target.value)} /></label>
        <label>Due through<input type="date" value={filters.to} onChange={e => set('to', e.target.value)} /></label>
        <button type="button" className="secondary-button" onClick={() => setFilters(clear)}>Clear filters</button>
      </div>
      {badRange && <p className="field-error" role="alert">The end date must be on or after the start date.</p>}
      <div className="admin-actions" ref={viewControls} role="group" aria-label="Milestone view">
        <button type="button" className="secondary-button" aria-pressed={view === 'list'} onClick={() => setView('list')}>List view</button>
        <button type="button" className="secondary-button" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Calendar view</button>
      </div>
      {view === 'calendar' ? <MilestoneCalendar records={rows} today={today} onDetails={openDetails} />
        : <RecordTable<(typeof rows)[number]> label="Milestones" rows={rows} columns={[
          { title: 'Milestone', sort: sortBy('title'), cell: row => <button type="button" className="text-link" onClick={event => openDetails(row.id, event.currentTarget)}>{row.title}</button> },
          ...(apprentices ? [{ title: 'Apprentice', sort: sortBy('apprenticeName'), cell: (row: (typeof rows)[number]) => row.apprenticeName ?? '—' }] : []),
          { title: 'Category', sort: sortBy('category'), cell: row => row.category },
          { title: 'Due date', sort: sortBy('dueOn'), cell: row => displayDay(row.dueOn) },
          { title: 'Status', sort: sortBy('status'), cell: row => <MilestoneStatus status={row.status} /> },
          { title: 'Completed on', sort: sortBy('completedOn'), cell: row => displayDay(row.completedOn) },
        ]} empty="No milestones match these filters." />}
    </Panel>
    {selected && <Panel title={selected.title} headingRef={detailsHeading}>
      {selected.description && <p>{selected.description}</p>}
      <dl className="profile-details">
        <div><dt>Category</dt><dd>{selected.category}</dd></div>
        <div><dt>Due date</dt><dd>{displayDay(selected.dueOn)}</dd></div>
        <div><dt>Completed on</dt><dd>{displayDay(selected.completedOn)}</dd></div>
        <div><dt>Status</dt><dd><MilestoneStatus status={milestoneStatus(selected, today)} /></dd></div>
        {selected.completedOn && selected.dueOn && <div><dt>Timing</dt><dd>
          <Status tone={selected.completedOn > selected.dueOn ? 'amber' : 'green'}>{selected.completedOn > selected.dueOn ? 'Completed late' : 'Completed on time'}</Status>
        </dd></div>}
      </dl>
      <div className="admin-actions">
        {onEdit && selected.active && selected.revision && <>
          <button className="secondary-button" type="button" onClick={() => onEdit(selected)}>Edit milestone</button>
          {!selected.completedOn && <button className="secondary-button" type="button" onClick={() => onEdit(selected, true)}>Mark milestone complete</button>}
        </>}
        <button className="secondary-button" type="button" onClick={closeDetails}>Close milestone details</button>
      </div>
    </Panel>}
    <Panel title="Upcoming deadline agenda">
      {agenda.length ? <ul className="record-list">{agenda.map(row => <li className="record-row" key={row.id}>
        <div className="record-copy"><button className="text-link" type="button" onClick={event => openDetails(row.id, event.currentTarget)}>{row.title}</button>
          <p>{displayDay(row.dueOn)} · {row.category}</p></div>
        <MilestoneStatus status={row.status} />
      </li>)}</ul> : <p className="empty-copy">No upcoming deadlines match these filters.</p>}
    </Panel>
  </div>
}
