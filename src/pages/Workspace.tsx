import { DashboardBanner } from '../components/DashboardBanner'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, CalendarDays, CalendarX, GraduationCap, ListChecks, Users } from 'lucide-react'
import { PageHeading } from '../components/PageHeading'
import { Panel } from '../components/Panel'
import { RecordTable } from '../components/RecordTable'
import { denied } from '../services/dataverseReads'
import type { CohortOverview, OverviewLoader, SignedInProfile } from '../services/workspaceService'

export function WorkspaceMessage({ kind, retry }: {
  kind: 'loading' | 'error' | 'denied'
  retry: () => void
}) {
  const messages = {
    loading: { title: 'Loading APSI', description: 'Checking your Dataverse workspace.' },
    error: { title: 'Workspace unavailable', description: 'APSI could not load your Dataverse workspace. Try again.' },
    denied: { title: 'Access denied', description: 'Your account does not have access to this APSI workspace.' },
  }
  return (
    <div className="panel state-panel" data-state={kind}>
      <div role={kind === 'loading' ? 'status' : 'alert'}><PageHeading {...messages[kind]} /></div>
      {kind === 'loading' && <LoadingSkeleton />}
      {kind === 'error' && <button className="primary-button" type="button" onClick={retry}>Try again</button>}
    </div>
  )
}

function displayAverage(average: number | null) {
  return average === null ? '—' : `${average}%`
}

export function Workspace({ identity, load, administration = false, managerDrilldown = false, managerSkills = false }: {
  identity: SignedInProfile
  load: OverviewLoader
  administration?: boolean
  managerDrilldown?: boolean
  managerSkills?: boolean
}) {
  const [result, setResult] = useState<CohortOverview | 'loading' | 'error' | 'denied'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')
  useEffect(() => {
    let current = true
    void load().then(
      (overview) => { if (current) setResult(overview) },
      (error: unknown) => { if (current) setResult(denied(error) ? 'denied' : 'error') },
    )
    return () => { current = false }
  }, [load, attempt])

  if (typeof result === 'string') return <WorkspaceMessage kind={result} retry={() => {
    setResult('loading')
    setAttempt((previous) => previous + 1)
  }} />

  const { apprentices, assessments, average, assignmentsUnavailable } = result
  const term = search.trim().toLocaleLowerCase('en-GB')
  const visibleApprentices = apprentices.filter((row) => !managerDrilldown ||
    `${row.name} ${row.programme}`.toLocaleLowerCase('en-GB').includes(term))
  const totals = apprentices.reduce((summary, row) => ({
    upcoming: summary.upcoming + row.upcoming, overdue: summary.overdue + row.overdue,
    achieved: summary.achieved + row.achieved, certifications: summary.certifications + row.certifications,
    evidenced: summary.evidenced + row.evidenced, skills: summary.skills + row.skills,
  }), { upcoming: 0, overdue: 0, achieved: 0, certifications: 0, evidenced: 0, skills: 0 })
  const metrics = [
    { title: 'Total apprentices', value: apprentices.length, detail: 'Accessible profiles', icon: Users, colour: 'mint' },
    { title: 'Average mark', value: displayAverage(average), detail: `Across ${assessments} marked assessments`, icon: GraduationCap, colour: 'blue' },
    { title: 'Upcoming milestones', value: totals.upcoming, detail: 'Due in the next 14 days', icon: CalendarDays, colour: 'sand' },
    { title: 'Overdue milestones', value: totals.overdue, detail: 'Open past their due date', icon: CalendarX, colour: 'sand' },
    { title: 'Certifications', value: `${totals.achieved} / ${totals.certifications}`, detail: 'Certifications achieved', icon: Award, colour: 'lavender' },
    { title: 'Skills & KSBs', value: `${totals.evidenced} / ${totals.skills}`, detail: 'Skills evidenced', icon: ListChecks, colour: 'blue' },
  ]
  return (
    <>
      <DashboardBanner label={administration ? 'Administrator dashboard' : 'Manager dashboard'} name={identity.firstName}
        description="Review progress across the apprentices you can access in Dataverse." />
      <section className="metric-grid cohort-metrics" aria-label="Apprentice cohort at a glance">
        {metrics.map(({ title, value, detail, icon: Icon, colour }) => (
          <article className="metric" key={title}>
            <div className="metric-top"><span className={`icon-tile ${colour}`}><Icon size={20} aria-hidden="true" /></span></div>
            <h2>{title}</h2><p className="metric-value">{value}</p><p className="metric-detail">{detail}</p>
          </article>
        ))}
      </section>
      <Panel title={managerDrilldown ? 'Apprentice directory' : 'Apprentice overview'} description={administration ? 'Manager names reflect direct Dataverse shares to users with the APSI Manager role.' : undefined}
        link={administration ? { to: '/admin/apprentices', label: 'Manage apprentices' } : undefined}>
        {assignmentsUnavailable && <p className="empty-copy" role="status">Manager assignments could not be verified.</p>}
        {managerDrilldown && <div className="filter-bar">
          <label>Search apprentices<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        </div>}
        <RecordTable label={managerDrilldown ? 'Apprentice directory' : 'Apprentice overview'} rows={visibleApprentices} columns={[
          { title: 'Apprentice', cell: (row) => managerDrilldown
            ? <Link className="text-link" to={`/manager/apprentices/${row.id}`}>{row.name}</Link> : row.name },
          { title: 'Programme', cell: (row) => row.programme },
          { title: 'Average mark', cell: (row) => displayAverage(row.average) },
          { title: 'Upcoming', cell: (row) => row.upcoming },
          { title: 'Overdue', cell: (row) => row.overdue },
          { title: 'Completed milestones', cell: (row) => row.completedMilestones ?? '—' },
          { title: 'Certifications achieved', cell: (row) => `${row.achieved} / ${row.certifications}` },
          { title: 'Skills evidenced', cell: (row) => managerDrilldown ? <Link className="text-link" to={`/manager/apprentices/${row.id}/skills`}
            aria-label={`${row.name} skills, ${row.evidenced} of ${row.skills} evidenced`}>{row.evidenced} / {row.skills}</Link> : `${row.evidenced} / ${row.skills}` },
          ...(administration ? [{
            title: 'Manager',
            cell: (row: CohortOverview['apprentices'][number]) =>
              row.managers?.length ? row.managers.join(', ') : assignmentsUnavailable ? 'Unavailable' : 'No direct share',
          }] : []),
        ]} empty={term ? 'No apprentices match your search.' : 'No apprentice profiles are available.'} />
      </Panel>
      {managerSkills && <Panel title="Skills evidence progress" link={{ to: '/manager/skills', label: 'View cohort evidence matrix' }}>
        <RecordTable label="Skills evidence progress" rows={visibleApprentices} columns={[
          { title: 'Apprentice', cell: row => <Link className="text-link" to={`/manager/apprentices/${row.id}/skills`}>{row.name} skills</Link> },
          { title: 'Assigned', cell: row => row.skills },
          { title: 'Evidenced', cell: row => row.evidenced },
          { title: 'Developing', cell: row => row.skillCoverage?.developing ?? '—' },
          { title: 'Not yet evidenced', cell: row => row.skills - row.evidenced },
          { title: 'Coverage', cell: row => displayAverage(row.skillCoverage?.rate ?? null) },
        ]} empty={term ? 'No apprentices match your search.' : 'No apprentice profiles are available.'} />
      </Panel>}
      {managerDrilldown && <Panel title="Certification progress by apprentice">
        <RecordTable label="Certification progress by apprentice" rows={visibleApprentices} columns={[
          { title: 'Apprentice', cell: row => <Link className="text-link" to={`/manager/apprentices/${row.id}/certifications`}>{row.name} certifications</Link> },
          { title: 'Achieved', cell: row => `${row.achieved} of ${row.certifications}` },
          { title: 'Planned', cell: row => row.certificationSummary?.planned ?? '—' },
          { title: 'In progress', cell: row => row.certificationSummary?.inProgress ?? '—' },
          { title: 'Expiring soon', cell: row => row.certificationSummary?.expiring ?? '—' },
          { title: 'Expired', cell: row => row.certificationSummary?.expired ?? '—' },
          { title: 'Achievement rate', cell: row => displayAverage(row.certificationSummary?.rate ?? null) },
        ]} empty={term ? 'No apprentices match your search.' : 'No apprentice profiles are available.'} />
      </Panel>}
    </>
  )
}
