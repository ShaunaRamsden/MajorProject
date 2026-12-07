import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'

export function Placeholder({ title, description }: { title: string; description: string }) {
  return (
    <div className="panel state-panel">
      <PageHeading title={title} description={description} />
      <Link className="text-link" to="/">Back to dashboard</Link>
    </div>
  )
}

export function ProgressMessage({ kind, retry }: {
  kind: 'loading' | 'empty' | 'denied' | 'error'
  retry: () => void
}) {
  const messages = {
    loading: { title: 'Loading your progress', description: 'Getting your apprenticeship records.' },
    empty: { title: 'No progress records', description: 'There are no apprenticeship records to display.' },
    denied: { title: 'Access unavailable', description: 'Your account does not have access to these records.' },
    error: { title: 'Progress unavailable', description: 'Something went wrong while loading your records. Try again.' },
  }

  return (
    <div className="panel state-panel" data-state={kind}>
      <div role={kind === 'error' ? 'alert' : 'status'}><PageHeading {...messages[kind]} /></div>
      {kind === 'loading' && <LoadingSkeleton />}
      {kind === 'error' && <button className="primary-button" type="button" onClick={retry}>Try again</button>}
    </div>
  )
}
