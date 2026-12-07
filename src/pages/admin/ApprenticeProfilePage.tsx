import { useCallback } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { RecordTable } from '../../components/RecordTable'
import { MilestoneStatus } from '../../components/Status'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import type { ApprenticeAdministration } from '../../services/apprenticeAdministration'
import { formatDate, ukToday } from '../../utils/dates'
import { milestoneStatus, summariseProgress } from '../../utils/progress'
import { ApprenticeshipBadge } from './ApprenticeDirectory'
import { ApprenticeReadMessage } from './ApprenticeReadMessage'

export function ApprenticeProfilePage({ service }: { service: ApprenticeAdministration }) {
  const { id = '' } = useParams()
  const load = useCallback(() => service.getDetail(id), [service, id])
  const { state, retry } = useApprenticeRead(load)
  const { state: locationState } = useLocation()
  if (state.kind !== 'ready') return <ApprenticeReadMessage kind={state.kind} retry={retry} />

  const { profile, account, managers, progress } = state.data
  const today = ukToday()
  const summary = summariseProgress(progress, today)
  const action = (locationState as { apprenticeSaved?: unknown } | null)?.apprenticeSaved
  return (
    <div className="page-stack">
      <div className="admin-actions"><Link className="text-link" to="/admin/apprentices">Back to apprentices</Link></div>
      <PageHeading title={profile.fullName} description={`Apprentice profile · ${profile.reference}`} />
      {action === 'created' && <p role="status" className="admin-notice">Apprentice profile created.</p>}
      {action === 'updated' && <p role="status" className="admin-notice">Apprentice profile updated.</p>}
      {profile.active && <div className="admin-actions"><Link className="primary-button" to="edit">Edit apprentice</Link></div>}
      <Panel title="Profile details">
        <dl className="profile-details">
          <div><dt>Full name</dt><dd>{profile.fullName}</dd></div>
          <div><dt>Preferred name</dt><dd>{profile.preferredName}</dd></div>
          <div><dt>Microsoft organisational account</dt><dd>{account ? `${account.name} (${account.email})` : 'Unavailable'}</dd></div>
          <div><dt>Apprentice reference</dt><dd>{profile.reference}</dd></div>
          <div><dt>Programme</dt><dd>{profile.programme}</dd></div>
          <div><dt>Pathway</dt><dd>{profile.pathway || 'No pathway recorded'}</dd></div>
          <div><dt>Apprenticeship level</dt><dd>{profile.level}</dd></div>
          <div><dt>Start date</dt><dd><time dateTime={profile.startDate}>{formatDate(profile.startDate)}</time></dd></div>
          <div><dt>Expected completion date</dt><dd><time dateTime={profile.expectedCompletionDate}>{formatDate(profile.expectedCompletionDate)}</time></dd></div>
          <div><dt>Apprenticeship status</dt><dd><ApprenticeshipBadge status={profile.status} /></dd></div>
          <div><dt>Manager</dt><dd>{managers ? managers.join(', ') || 'No direct APSI manager share' : 'Unavailable'}</dd></div>
          <div><dt>Record state</dt><dd>{profile.active ? 'Active' : 'Inactive'}</dd></div>
        </dl>
        <p className="empty-copy">Deactivation requires an approved retention policy.</p>
      </Panel>
      <Panel title="Progress summary">
        <dl className="profile-details">
          <div><dt>Academic average</dt><dd>{summary.average === null ? 'No marked assessments' : `${summary.average}% across ${progress.academicRecords.length} marked assessments`}</dd></div>
          <div><dt>Certifications achieved</dt><dd>{summary.achieved} of {progress.certifications.length}</dd></div>
          <div><dt>Upcoming milestones</dt><dd>{summary.due} due in the next 14 days</dd></div>
          <div><dt>Overdue milestones</dt><dd>{summary.overdue}</dd></div>
          <div><dt>Skills and KSBs evidenced</dt><dd>{summary.evidenced} of {progress.apprenticeSkills.length}</dd></div>
        </dl>
      </Panel>
      <Panel title="Open milestones">
        <RecordTable label="Open milestones" rows={summary.openMilestones} columns={[
          { title: 'Milestone', cell: (row) => row.title },
          { title: 'Due date', cell: (row) => <time dateTime={row.dueOn}>{formatDate(row.dueOn)}</time> },
          { title: 'Status', cell: (row) => <MilestoneStatus status={milestoneStatus(row, today)} /> },
        ]} empty="No open milestones." />
      </Panel>
      <Panel title="Progress reviews">
        <RecordTable label="Progress reviews" rows={progress.reviews} columns={[
          { title: 'Review', cell: (row) => row.title },
          { title: 'Reviewer', cell: (row) => row.reviewer },
          { title: 'Scheduled date', cell: (row) => <time dateTime={row.scheduledOn}>{formatDate(row.scheduledOn)}</time> },
          { title: 'Status', cell: (row) => row.status === 'complete' ? 'Complete' : 'Scheduled' },
        ]} empty="No progress reviews have been recorded." />
      </Panel>
    </div>
  )
}
