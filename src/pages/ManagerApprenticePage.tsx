import { CertificationWorkspace } from '../components/CertificationWorkspace'
import { MilestoneWorkspace } from '../components/MilestoneWorkspace'
import { ukToday } from '../utils/dates'
import { useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApprenticeProgressOverview } from '../components/ApprenticeProgressOverview'
import { PageHeading } from '../components/PageHeading'
import { useApprenticeRead } from '../hooks/useApprenticeRead'
import type { ApprenticeProgress } from '../models/progress'
import { WorkspaceMessage } from './Workspace'

export function ManagerApprenticePage({ read, certificationsOnly = false }: {
  read: (id: string) => Promise<ApprenticeProgress>
  certificationsOnly?: boolean
}) {
  const { id = '' } = useParams()
  const load = useCallback(() => read(id), [id, read])
  const { state, retry } = useApprenticeRead(load)
  if (state.kind !== 'ready') return <WorkspaceMessage kind={state.kind === 'not-found' ? 'denied' : state.kind} retry={retry} />
  const progress = state.data
  const today = ukToday()
  const profilePath = `/manager/apprentices/${id}`
  if (certificationsOnly) return <div className="page-stack">
    <div className="admin-actions"><Link className="text-link" to={profilePath}>Back to apprentice overview</Link></div>
    <PageHeading title={`${progress.apprentice.fullName} · Certifications`} description={progress.apprentice.programme} />
    <CertificationWorkspace records={progress.certifications} today={today} />
  </div>
  return (
    <div className="page-stack">
      <div className="admin-actions"><Link className="text-link" to="/manager">Back to manager dashboard</Link></div>
      <PageHeading title={progress.apprentice.fullName} description={progress.apprentice.programme} />
      <div className="admin-actions"><Link className="text-link" to={`${profilePath}/certifications`}>View certifications</Link></div>
      <ApprenticeProgressOverview progress={progress} includeAcademicRecords />
      <MilestoneWorkspace records={progress.milestones} today={today} />
    </div>
  )
}
