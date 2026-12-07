import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { RecordTable } from '../../components/RecordTable'
import { Status } from '../../components/Status'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import type { ApprenticeAssignment, ManagerAdministration } from '../../services/managerAdministration'
import { WorkspaceMessage } from '../Workspace'
import { ManagerAssignmentEditor } from './ManagerAssignmentEditor'

function AssignmentTable({ label, rows }: { label: string; rows: ApprenticeAssignment[] }) {
  return <RecordTable label={label} rows={rows} columns={[
    { title: 'Apprentice', cell: (row) => <Link className="text-link" to={`/admin/apprentices/${row.id}`}>{row.name}</Link> },
    { title: 'Reference', cell: (row) => row.reference },
    { title: 'Programme', cell: (row) => row.programme },
    { title: 'Record state', cell: (row) => row.active ? 'Active' : 'Inactive' },
  ]} empty="No apprentice profiles to display." />
}

export function ManagersPage({ service }: { service: ManagerAdministration }) {
  const load = useCallback(() => service.load(), [service])
  const { state, retry } = useApprenticeRead(load)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState<{ field: 'name' | 'assigned'; ascending: boolean }>({ field: 'name', ascending: true })
  const [success, setSuccess] = useState(false)
  if (state.kind !== 'ready') return <WorkspaceMessage kind={state.kind === 'not-found' ? 'error' : state.kind} retry={retry} />

  const { managers, apprentices } = state.data
  const assigned = apprentices.filter((row) => row.state === 'assigned')
  const unassigned = apprentices.filter((row) => row.state === 'unassigned')
  const review = apprentices.filter((row) => row.state === 'review')
  const managerNames = new Map(managers.map((row) => [row.id, row.name]))
  const counts = new Map<string, number>()
  for (const row of assigned) {
    const manager = row.managerIds[0]
    if (manager) counts.set(manager, (counts.get(manager) ?? 0) + 1)
  }
  const query = search.trim().toLocaleLowerCase('en-GB')
  const rows = managers.map((row) => ({ ...row, assigned: counts.get(row.id) ?? 0 })).filter((row) =>
    row.name.toLocaleLowerCase('en-GB').includes(query) &&
    (filter !== 'assigned' || row.assigned > 0) && (filter !== 'available' || row.eligible && row.assigned === 0),
  ).sort((a, b) => {
    const alphabetical = a.name.localeCompare(b.name, 'en-GB')
    const order = sort.field === 'name' ? alphabetical : a.assigned - b.assigned
    return (sort.ascending ? order : -order) || alphabetical
  })
  function sortBy(field: 'name' | 'assigned') {
    const direction = sort.field === field ? (sort.ascending ? 'ascending' : 'descending') : undefined
    return {
      direction: direction as 'ascending' | 'descending' | undefined,
      onClick: () => setSort((current) => ({ field, ascending: current.field !== field || !current.ascending })),
    }
  }
  const totals = [['Total managers', managers.length], ['Verified assignments', assigned.length],
    ['Unassigned apprentices', unassigned.length], ['Needs review', review.length]] as const
  return (
    <div className="page-stack">
      <PageHeading title="Managers" description="Review direct Read shares for APSI managers across apprentice profiles and related records." />
      {success && <p className="admin-notice" role="status">The assignment change was verified.</p>}
      <section className="metric-grid" aria-label="Manager assignment statistics">
        {totals.map(([name, value]) => <article className="metric" key={name}><h2>{name}</h2><p className="metric-value">{value}</p></article>)}
      </section>
      <Panel title="Manager directory" description="Users with a direct APSI Manager role in Dataverse.">
        <div className="filter-bar">
          <label>Search managers<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <label>Assignment filter<select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">All managers</option>
            <option value="assigned">Has verified assignments</option>
            <option value="available">Eligible with no verified assignments</option>
          </select></label>
          <button type="button" className="secondary-button" onClick={() => { setSuccess(false); retry() }}>Refresh assignments</button>
        </div>
        <RecordTable label="Manager directory" rows={rows} columns={[
          { title: 'Manager', sort: sortBy('name'), cell: (row) => <Link className="text-link" to={row.id}>{row.name}</Link> },
          { title: 'Verified apprentices', sort: sortBy('assigned'), cell: (row) => row.assigned },
          { title: 'Eligibility', cell: (row) => <Status tone={row.eligible ? 'green' : 'neutral'}>{row.eligible ? 'Eligible' : 'Unavailable'}</Status> },
        ]} empty={managers.length ? 'No managers match your filters.' : 'No APSI managers were found.'} />
      </Panel>
      <Panel title="Unassigned apprentices" description={service.change ? 'These profiles have no primary manager in the verified assignment service.'
        : 'No direct shares to an APSI Manager were found on these profiles or their related records.'}>
        <AssignmentTable label="Unassigned apprentices" rows={unassigned} />
      </Panel>
      {review.length > 0 && <Panel title="Assignments needing review"
        description="Multiple managers, incomplete shares, excess rights or an ineligible manager need review.">
        <RecordTable label="Assignments needing review" rows={review} columns={[
          { title: 'Apprentice', cell: (row) => <Link className="text-link" to={`/admin/apprentices/${row.id}`}>{row.name}</Link> },
          { title: 'Managers with observed shares', cell: (row) => row.managerIds.map((id) => managerNames.get(id)).join(', ') },
        ]} empty="No assignments need review." />
      </Panel>}
      {service.change ? <ManagerAssignmentEditor directory={state.data} change={service.change} onRefresh={retry} onVerified={() => {
        setSuccess(true)
        retry()
      }} /> : <Panel title="Assignment changes"><p className="empty-copy">Assign, reassign and remove will be available when the Dataverse assignment service is configured.</p></Panel>}
    </div>
  )
}

export function ManagerProfilePage({ service }: { service: ManagerAdministration }) {
  const { id } = useParams()
  const load = useCallback(() => service.load(), [service])
  const { state, retry } = useApprenticeRead(load)
  if (state.kind !== 'ready') return <WorkspaceMessage kind={state.kind === 'not-found' ? 'error' : state.kind} retry={retry} />
  const manager = state.data.managers.find((entry) => entry.id === id)
  if (!manager) return <PageHeading title="Manager unavailable" description="This APSI manager could not be found." />
  const assigned = state.data.apprentices.filter((row) => row.state === 'assigned' && row.managerIds[0] === manager.id)
  const review = state.data.apprentices.filter((row) => row.state === 'review' && row.managerIds.includes(manager.id))
  return (
    <div className="page-stack">
      <Link className="text-link" to="/admin/managers">Back to managers</Link>
      <PageHeading title={manager.name} description={manager.eligible ? 'Eligible APSI manager' : 'This APSI manager is unavailable for assignments.'} />
      <Panel title="Verified apprentices" description={`${assigned.length} with ${service.change ? 'managed' : 'direct'} Read access verified across related records`}>
        <AssignmentTable label="Verified apprentices" rows={assigned} />
      </Panel>
      {review.length > 0 && <Panel title="Shares needing review"><AssignmentTable label="Shares needing review" rows={review} /></Panel>}
    </div>
  )
}
