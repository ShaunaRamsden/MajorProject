import { useId } from 'react'
import { Link } from 'react-router-dom'
import { ProfileAvatar } from '../components/ProfileAvatar'
import { PageHeading } from '../components/PageHeading'
import { Panel } from '../components/Panel'
import type { PreferenceControls } from '../hooks/usePreferences'
import { categoryNames, notificationCategories, type NotificationCategory } from '../services/preferences'
import type { SignedInProfile, WorkspaceResult } from '../services/workspaceService'
import { version } from '../../package.json'

type Role = 'Administrator' | 'Manager' | 'Apprentice'

export function SettingsPage({ identity, roles, synthetic, preferences }: {
  identity?: SignedInProfile
  roles: readonly Role[]
  synthetic: boolean
  preferences: PreferenceControls
}) {
  const { values, update, reset, browserAvailable } = preferences
  return <div className="page-stack settings-page">
    <PageHeading title="Settings" description="Manage your display and notification preferences and view your account." />
    <Panel title="Account">
      {identity && <div className="settings-identity">
        <ProfileAvatar displayName={identity.fullName} loadPhoto={identity.loadPhoto} />
        <strong>{identity.fullName}</strong>
      </div>}
      <dl className="profile-details">
        {identity?.workAccount && <div><dt>Work account</dt><dd>{identity.workAccount}</dd></div>}
        <div><dt>Workspace access</dt><dd>{roles.join(', ') || 'No workspace access'}</dd></div>
        <div><dt>Authentication</dt><dd>{synthetic ? 'Fictional local preview' : 'Microsoft Entra ID'}</dd></div>
        <div><dt>Data connection</dt><dd>{synthetic ? 'Fictional data' : 'Connected to Dataverse'}</dd></div>
      </dl>
      {roles.includes('Apprentice') && <p><Link to="/self-service">My profile and submissions</Link></p>}
    </Panel>

    <Panel title="Appearance and accessibility" description="These choices apply to this account in this browser.">
      <fieldset className="admin-fields">
        <legend className="sr-only">Appearance and accessibility preferences</legend>
        <label htmlFor="settings-theme">Theme
          <select id="settings-theme" value={values.theme} onChange={event => {
            const theme = event.target.value
            if (theme === 'system' || theme === 'light' || theme === 'dark') update(previous => ({ ...previous, theme }))
          }}>
            <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
          </select>
        </label>
        <label htmlFor="settings-density">Display density
          <select id="settings-density" value={values.density} onChange={event => {
            const density = event.target.value
            if (density === 'comfortable' || density === 'compact') update(previous => ({ ...previous, density }))
          }}>
            <option value="comfortable">Comfortable</option><option value="compact">Compact</option>
          </select>
        </label>
      </fieldset>
      <label className="preference-check">
        <input type="checkbox" checked={values.reduceMotion} onChange={event => {
          const reduceMotion = event.target.checked
          update(previous => ({ ...previous, reduceMotion }))
        }} />
        Reduce motion
      </label>
      <p>APSI also respects your device’s reduced motion setting.</p>
    </Panel>

    <Panel title="Notification preferences"
      description="Optional choices are saved locally for preview. Delivery and synchronisation are awaiting future integration.">
      <div className="notification-settings">
        {categoryNames.filter(category => category === 'escalation' ? roles.includes('Manager')
          : category === 'submission' || roles.includes('Apprentice')).map(category =>
          <NotificationSetting key={category} {...{ category, preferences }} />)}
      </div>
      <p>Mandatory organisational communications are managed separately from these optional choices.</p>
    </Panel>

    <Panel title="Reset preferences" description="Restore the system theme, comfortable spacing and the default notification choices.">
      <button type="button" className="secondary-button" onClick={reset}>Reset to defaults</button>
      <p className="preference-storage" role="status">
        {browserAvailable ? 'Changes are saved in this browser.' : 'Browser saving is unavailable. Changes apply to this visit only.'}
      </p>
    </Panel>

    <Panel title="Help and about APSI">
      <p>APSI is the Apprenticeship Progress and Skills Intelligence platform. It brings academic progress, deadlines, certifications, skills and reviews into one workspace.</p>
      <ul>
        {roles.includes('Apprentice') && <li>Apprentices use My progress for their records and My profile and submissions to track contributions.</li>}
        {roles.includes('Manager') && <li>Managers use the workspace to monitor progress and reviews for apprentices they are authorised to see.</li>}
        {roles.includes('Administrator') && <li>Administrators maintain authorised programme records and can view <Link to="/admin/settings">application diagnostics</Link>.</li>}
        <li>The academic average is an unweighted mean of marked assessments. A recorded zero counts and unmarked assessments are excluded.</li>
        <li>Evidence coverage is the share of assigned skills marked as evidenced. Formal competency is assessed separately.</li>
        <li>Upcoming deadlines count open milestones due in the next 14 days, including today. Certification counts reflect recorded achievements.</li>
        <li>Apprentice contributions await an authorised decision. A returned contribution includes feedback and can be amended.</li>
        <li>Use the chart summaries and record tables for a text view. Keyboard focus remains visible in all appearance modes.</li>
      </ul>
      <p>For access or record corrections, use your organisation’s usual support channel.</p>
    </Panel>
  </div>
}

function NotificationSetting({ category, preferences }: { category: NotificationCategory; preferences: PreferenceControls }) {
  const id = useId()
  const definition = notificationCategories[category]
  const choice = preferences.values.notifications[category]
  function updateChoice(change: Partial<typeof choice>) {
    preferences.update(previous => ({
      ...previous,
      notifications: { ...previous.notifications, [category]: { ...previous.notifications[category], ...change } },
    }))
  }
  return <div className="notification-option">
    <label className="preference-check">
      <input type="checkbox" checked={choice.enabled} onChange={event => updateChoice({ enabled: event.target.checked })} />
      {definition.label}
    </label>
    {'leadTimes' in definition && <label className="preference-lead" htmlFor={id}>
      Reminder lead time
      <select id={id} aria-label={`Reminder lead time for ${definition.label.toLocaleLowerCase('en-GB')}`} value={choice.leadDays} onChange={event => {
        const leadDays = Number(event.target.value)
        if (definition.leadTimes.includes(leadDays)) updateChoice({ leadDays })
      }}>
        {definition.leadTimes.map(days => <option key={days} value={days}>{days} {days === 1 ? 'day' : 'days'} before</option>)}
      </select>
    </label>}
  </div>
}

const displayTimestamp = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London',
})

export function AdministratorDiagnostics({ access, checkedAt }: {
  access: Extract<WorkspaceResult, { kind: 'ready' }>
  checkedAt?: string
}) {
  const capabilities = [
    { label: 'Apprentice profile administration', available: Boolean(access.apprentices), writable: Boolean(access.apprentices) },
    { label: 'Manager assignments', available: Boolean(access.managers), writable: Boolean(access.managers?.change) },
    { label: 'Academic records', available: Boolean(access.academic), writable: Boolean(access.academic?.update || access.academic?.provisioning) },
    { label: 'Milestones', available: Boolean(access.milestones), writable: Boolean(access.milestones?.provisioning) },
    { label: 'Certifications', available: Boolean(access.certifications), writable: Boolean(access.certifications?.provisioning) },
    { label: 'Skills and evidence', available: Boolean(access.skills), writable: Boolean(access.skills?.provisioning) },
    { label: 'Progress reviews', available: Boolean(access.adminReviews), writable: Boolean(access.adminReviews?.provisioning) },
  ]
  const provisioning = [
    access.managers?.change, access.academic?.provisioning, access.milestones?.provisioning,
    access.certifications?.provisioning, access.skills?.provisioning, access.adminReviews?.provisioning,
  ]
  const provisioningAvailable = provisioning.filter(Boolean).length
  return <div className="page-stack settings-page">
    <PageHeading title="Application diagnostics" description="Connection and capability information for this administrator workspace." />
    <Panel title="Application information">
      <dl className="profile-details">
        <div><dt>Application version</dt><dd>{version}</dd></div>
        <div><dt>Data provider</dt><dd>Microsoft Dataverse</dd></div>
        <div><dt>Connection status</dt><dd>Connected</dd></div>
        <div><dt>Last successful workspace access check</dt><dd>{checkedAt
          ? <time dateTime={checkedAt}>{displayTimestamp.format(new Date(checkedAt))} (UK time)</time>
          : 'Unavailable'}</dd></div>
        <div><dt>Operating status</dt><dd>{capabilities.some(item => item.writable)
          ? 'Writes enabled for selected capabilities' : 'Read-only workspace'}</dd></div>
      </dl>
    </Panel>
    <Panel title="Administration capabilities">
      <dl className="profile-details">{capabilities.map(item => <div key={item.label}>
        <dt>{item.label}</dt><dd>{item.writable ? 'Writes available' : item.available ? 'Read-only' : 'Unavailable'}</dd>
      </div>)}</dl>
      <p>{provisioningAvailable ? `Secure provisioning is available for ${provisioningAvailable} of ${provisioning.length} listed management areas.`
        : 'Secure provisioning services are unavailable in this workspace.'}</p>
      <p>Apprentice self-service writes await native Dataverse verification.</p>
      <Link to="/settings">Back to personal settings</Link>
    </Panel>
  </div>
}
