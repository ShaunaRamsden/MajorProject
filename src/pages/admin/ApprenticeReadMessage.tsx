import { LoadingSkeleton } from '../../components/LoadingSkeleton'
import { Link } from 'react-router-dom'
import { PageHeading } from '../../components/PageHeading'

export function ApprenticeReadMessage({ kind, retry }: {
  kind: 'loading' | 'error' | 'denied' | 'not-found'
  retry: () => void
}) {
  const messages = {
    loading: { title: 'Loading apprentices', description: 'Retrieving apprentice data from Dataverse.' },
    error: { title: 'Apprentices unavailable', description: 'Dataverse could not return the requested data. Try again.' },
    denied: { title: 'Access denied', description: 'Dataverse has not granted access to these apprentice records.' },
    'not-found': { title: 'Apprentice unavailable', description: 'This apprentice profile could not be found.' },
  }
  return (
    <div className="panel state-panel" data-state={kind}>
      <div role={kind === 'loading' ? 'status' : 'alert'}><PageHeading {...messages[kind]} /></div>
      {kind === 'loading' && <LoadingSkeleton />}
      <div className="admin-actions">
        {kind === 'error' && <button className="primary-button" type="button" onClick={retry}>Try again</button>}
        {kind === 'not-found' && <Link className="text-link" to="/admin/apprentices">Back to apprentices</Link>}
      </div>
    </div>
  )
}
