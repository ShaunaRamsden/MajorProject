import { PageHeading } from '../components/PageHeading'
import { Panel } from '../components/Panel'
import { RecordTable } from '../components/RecordTable'
import type { WorkspaceState } from '../hooks/useWorkspace'

export function Workspace({ state, retry, administration = false }: {
  state: WorkspaceState
  retry: () => void
  administration?: boolean
}) {
  const title = administration ? 'APSI administration' : 'Manager dashboard'
  const failed = state.kind === 'error' ||
    (administration && state.kind === 'ready' && state.adminCheckFailed)
  if (failed || state.kind === 'loading') {
    return (
      <div className="panel state-panel">
        <div role={failed ? 'alert' : 'status'}>
          <PageHeading title={title} description={failed ? 'Workspace access could not be checked.' : 'Checking workspace access.'} />
        </div>
        {failed && <button className="primary-button" type="button" onClick={retry}>Try again</button>}
      </div>
    )
  }
  if (state.kind !== 'ready' || (administration ? !state.canAdminister : !state.apprentices.length)) {
    return <div className="panel state-panel"><PageHeading title="Access unavailable"
      description="Your account does not currently have access to this workspace." /></div>
  }

  const description = administration
    ? 'View apprentice profiles available to you through APSI’s Dataverse permissions.'
    : 'View apprentice profiles you have permission to read.'
  return (
    <>
      <PageHeading title={title} description={description} />
      <Panel title="Apprentices">
        <RecordTable label="Apprentices" rows={state.apprentices} columns={[
          { title: 'Apprentice', cell: (row) => row.name },
          { title: 'Programme', cell: (row) => row.programme },
        ]} empty="No apprentice profiles are available." />
      </Panel>
    </>
  )
}
