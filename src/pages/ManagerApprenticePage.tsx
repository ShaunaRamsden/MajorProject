import { MilestoneWorkspace } from '../components/MilestoneWorkspace'
import { ukToday } from '../utils/dates'
import { useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApprenticeProgressOverview } from '../components/ApprenticeProgressOverview'
import { PageHeading } from '../components/PageHeading'
import { useApprenticeRead } from '../hooks/useApprenticeRead'
import type { ApprenticeProgress } from '../models/progress'
import { WorkspaceMessage } from './Workspace'

export function ManagerApprenticePage({ read }: { read: (id: string) => Promise<ApprenticeProgress> }) {
  const { id = '' } = useParams()
  const load = useCallback(() => read(id), [id, read])
  const { state, retry } = useApprenticeRead(load)
  if (state.kind !== 'ready') return <WorkspaceMessage kind={state.kind === 'not-found' ? 'denied' : state.kind} retry={retry} />
  const progress = state.data
  return (
    <div className="page-stack">
      <div className="admin-actions"><Link className="text-link" to="/manager">Back to manager dashboard</Link></div>
      <PageHeading title={progress.apprentice.fullName} description={progress.apprentice.programme} />
      <ApprenticeProgressOverview progress={progress} includeAcademicRecords />
      <MilestoneWorkspace records={progress.milestones} today={ukToday()} />
    </div>
  )
}
