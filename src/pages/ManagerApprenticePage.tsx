import { SkillsWorkspace } from '../components/SkillsWorkspace'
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

export function ManagerApprenticePage({ read, view, reviewsAvailable }: {
  read: (id: string) => Promise<ApprenticeProgress>
  view?: 'certifications' | 'skills'
  reviewsAvailable?: boolean
}) {
  const { id = '' } = useParams()
  const load = useCallback(() => read(id), [id, read])
  const { state, retry } = useApprenticeRead(load)
  if (state.kind !== 'ready') return <WorkspaceMessage kind={state.kind === 'not-found' ? 'denied' : state.kind} retry={retry} />
  const progress = state.data
  const today = ukToday()
  const profilePath = `/manager/apprentices/${id}`
  if (view) return <div className="page-stack">
    <div className="admin-actions"><Link className="text-link" to={profilePath}>Back to apprentice overview</Link></div>
    <PageHeading title={`${progress.apprentice.fullName} · ${view === 'certifications' ? 'Certifications' : 'Skills & KSBs'}`} description={progress.apprentice.programme} />
    {view === 'certifications' ? <CertificationWorkspace records={progress.certifications} today={today} />
      : <SkillsWorkspace skills={progress.skills} assignments={progress.apprenticeSkills} />}
  </div>
  return (
    <div className="page-stack">
      <div className="admin-actions"><Link className="text-link" to="/manager">Back to manager dashboard</Link></div>
      <PageHeading title={progress.apprentice.fullName} description={progress.apprentice.programme} />
      <div className="admin-actions">
        <Link className="text-link" to={`${profilePath}/certifications`}>View certifications</Link>
        <Link className="text-link" to={`${profilePath}/skills`}>View skills</Link>
        {reviewsAvailable && <Link className="text-link" to={`${profilePath}/reviews`}>View progress reviews</Link>}
      </div>
      <ApprenticeProgressOverview progress={progress} includeAcademicRecords />
      <MilestoneWorkspace records={progress.milestones} today={today} />
    </div>
  )
}
