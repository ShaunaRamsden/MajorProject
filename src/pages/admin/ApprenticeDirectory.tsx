import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { RecordTable } from '../../components/RecordTable'
import { Status } from '../../components/Status'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import { apprenticeshipStatuses, type StoredApprenticeshipStatus } from '../../models/apprenticeAdministration'
import type { ApprenticeAdministration } from '../../services/apprenticeAdministration'
import { missingPathway, selectApprentices, type ApprenticeFilters, type ApprenticeSort } from '../../utils/apprenticeAdministration'
import { formatDate } from '../../utils/dates'
import { ApprenticeReadMessage } from './ApprenticeReadMessage'

const defaultFilters: ApprenticeFilters = { query: '', programme: '', pathway: '', status: '' }
const statusTone = { Planned: 'neutral', Active: 'green', 'On Hold': 'amber', Completed: 'green', Withdrawn: 'neutral' } as const

export function ApprenticeshipBadge({ status }: { status: StoredApprenticeshipStatus }) {
  return <Status tone={statusTone[status]}>{status === 'Planned' ? 'Planned (legacy)' : status}</Status>
}

export function ApprenticeDirectory({ service }: { service: ApprenticeAdministration }) {
  const load = useCallback(() => service.list(), [service])
  const { state, retry } = useApprenticeRead(load)
  const [filters, setFilters] = useState(defaultFilters)
  const [sort, setSort] = useState<{ key: ApprenticeSort; ascending: boolean }>({ key: 'fullName', ascending: true })
  if (state.kind !== 'ready') return <ApprenticeReadMessage kind={state.kind} retry={retry} />

  const profiles = state.data
  const programmes = [...new Set(profiles.map((profile) => profile.programme))].sort((a, b) => a.localeCompare(b, 'en-GB'))
  const pathways = [...new Set(profiles.map((profile) => profile.pathway || missingPathway))].sort((a, b) => a.localeCompare(b, 'en-GB'))
  const rows = selectApprentices(profiles, filters, sort.key, sort.ascending)
  function sortBy(key: ApprenticeSort) {
    const direction = sort.key === key ? (sort.ascending ? 'ascending' : 'descending') : undefined
    return {
      direction: direction as 'ascending' | 'descending' | undefined,
      onClick: () => setSort((current) => ({ key, ascending: current.key !== key || !current.ascending })),
    }
  }
  const statistics = [
    ['Total profiles', profiles.length],
    ['Active profiles', profiles.filter((row) => row.active).length],
    ['Active apprenticeships', profiles.filter((row) => row.status === 'Active').length],
    ['Completed', profiles.filter((row) => row.status === 'Completed').length],
  ] as const
  return (
    <div className="page-stack">
      <PageHeading title="Apprentices" description="Find and manage apprentice profiles in Dataverse." />
      {service.canOnboard && <div className="admin-actions"><Link className="primary-button" to="new">Add apprentice</Link></div>}
      {!service.canOnboard && <p className="empty-copy">Adding an apprentice requires Dataverse account provisioning permissions.</p>}
      <section className="metric-grid" aria-label="Apprentice directory statistics">
        {statistics.map(([title, count]) => <article className="metric" key={title}>
          <h2>{title}</h2><p className="metric-value">{count}</p>
        </article>)}
      </section>
      <Panel title="Apprentice directory">
        <div className="filter-bar">
          <label>Search apprentices<input type="search" value={filters.query} placeholder="Name, reference or programme"
            onChange={(event) => setFilters({ ...filters, query: event.target.value })} /></label>
          <label>Programme<select value={filters.programme} onChange={(event) => setFilters({ ...filters, programme: event.target.value })}>
            <option value="">All programmes</option>{programmes.map((value) => <option key={value}>{value}</option>)}
          </select></label>
          <label>Pathway<select value={filters.pathway} onChange={(event) => setFilters({ ...filters, pathway: event.target.value })}>
            <option value="">All pathways</option>{pathways.map((value) => <option key={value}>{value}</option>)}
          </select></label>
          <label>Apprenticeship status<select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
            <option value="">All statuses</option>{apprenticeshipStatuses.map((value) => <option key={value}>{value}</option>)}
            {profiles.some((profile) => profile.status === 'Planned') && <option value="Planned">Planned (legacy)</option>}
          </select></label>
          <button className="secondary-button" type="button" onClick={() => setFilters(defaultFilters)}>Clear filters</button>
        </div>
        <p className="empty-copy" role="status">Showing {rows.length} of {profiles.length} profiles</p>
        <RecordTable label="Apprentice directory" rows={rows} columns={[
          { title: 'Name', sort: sortBy('fullName'), cell: (profile) => <Link className="text-link" to={profile.id}>{profile.fullName}</Link> },
          { title: 'Reference', sort: sortBy('reference'), cell: (profile) => profile.reference },
          { title: 'Programme', sort: sortBy('programme'), cell: (profile) => profile.programme },
          { title: 'Pathway', sort: sortBy('pathway'), cell: (profile) => profile.pathway || '—' },
          { title: 'Apprenticeship status', sort: sortBy('status'), cell: (profile) => <ApprenticeshipBadge status={profile.status} /> },
          { title: 'Start date', sort: sortBy('startDate'), cell: (profile) => <time dateTime={profile.startDate}>{formatDate(profile.startDate)}</time> },
          { title: 'Record state', cell: (profile) => profile.active ? 'Active' : 'Inactive' },
        ]} empty={profiles.length ? 'No apprentices match your filters.' : 'There are no apprentice profiles available.'} />
      </Panel>
    </div>
  )
}
