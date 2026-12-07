import { useCallback } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import type { ApprenticeAdministration } from '../../services/apprenticeAdministration'
import { formatDate } from '../../utils/dates'
import { ApprenticeProgressOverview } from '../../components/ApprenticeProgressOverview'
import { ApprenticeshipBadge } from './ApprenticeDirectory'
import { ApprenticeReadMessage } from './ApprenticeReadMessage'

export function ApprenticeProfilePage({ service }: { service: ApprenticeAdministration }) {
  const { id = '' } = useParams()
  const load = useCallback(() => service.getDetail(id), [service, id])
  const { state, retry } = useApprenticeRead(load)
  const { state: locationState } = useLocation()
  if (state.kind !== 'ready') return <ApprenticeReadMessage kind={state.kind} retry={retry} />

  const { profile, account, managers, progress } = state.data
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
      <ApprenticeProgressOverview progress={progress} />
    </div>
  )
}
