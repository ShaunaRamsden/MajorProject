import { Link } from 'react-router-dom'
import { Panel } from './components/Panel'
import { ReviewQueue, SelfServicePage } from './pages/SelfServicePage'
import type { SelfService, SubmissionType } from './services/selfService'
import { ReviewsPage } from './pages/ReviewsPage'
import { ManagerSkills } from './pages/ManagerSkills'
import { SkillsPage } from './pages/admin/SkillsPage'
import { CertificationsPage } from './pages/admin/CertificationsPage'
import { MilestonesPage } from './pages/admin/MilestonesPage'
import { AddAssessmentPage, AcademicRecordsPage, AssessmentPage } from './pages/admin/AcademicRecordsPage'
import { Navigate, Route, Routes } from 'react-router-dom'
import { navigation } from './config/navigation'
import { useProgress } from './hooks/useProgress'
import { useWorkspace } from './hooks/useWorkspace'
import { AppLayout } from './layouts/AppLayout'
import { AcademicProgress } from './pages/AcademicProgress'
import { Dashboard } from './pages/Dashboard'
import { ManagerApprenticePage } from './pages/ManagerApprenticePage'
import { Deadlines } from './pages/Deadlines'
import { Certifications, Reviews, Skills } from './pages/ProgressRecords'
import { Placeholder, ProgressMessage } from './pages/RouteMessages'
import { Workspace, WorkspaceMessage } from './pages/Workspace'
import { ApprenticeDirectory } from './pages/admin/ApprenticeDirectory'
import { AddApprentice, EditApprentice } from './pages/admin/ApprenticeForm'
import { ApprenticeProfilePage } from './pages/admin/ApprenticeProfilePage'
import { ManagerProfilePage, ManagersPage } from './pages/admin/ManagersPage'
import type { ProgressService } from './services/progressService'
import type { WorkspaceService } from './services/workspaceService'
import { ukToday } from './utils/dates'

export type AppSource =
  | { kind: 'synthetic'; progress: ProgressService; selfService?: SelfService; managerQueue?: SelfService; administratorQueue?: SelfService }
  | { kind: 'dataverse'; workspace: WorkspaceService }

export default function App({ source }: { source: AppSource }) {
  const synthetic = source.kind === 'synthetic'
  const workspace = useWorkspace(synthetic ? undefined : source.workspace)
  const access = workspace.state.kind === 'ready' ? workspace.state : undefined
  const selfService = synthetic ? source.selfService : undefined
  const personalService = synthetic ? source.progress : access?.personal
  const { state, retry, refresh } = useProgress(personalService)
  const progress = state.kind === 'ready' ? state.progress : undefined
  const today = state.kind === 'ready' ? state.today : access && ukToday()
  const displayName = synthetic ? progress?.apprentice.fullName : access?.identity.fullName
  const locked = <WorkspaceMessage kind={workspace.state.kind === 'ready' ? 'denied' : workspace.state.kind} retry={workspace.retry} />
  const progressMessage = personalService && state.kind !== 'ready'
    ? <ProgressMessage kind={state.kind} retry={retry} /> : locked
  const dashboard = state.kind === 'ready' && personalService
    ? <Dashboard {...state} firstName={access?.identity.firstName} selfService={selfService} /> : progressMessage
  const visibleNavigation = navigation.filter(({ path, group }) => {
    if (path === '/') return synthetic
    if (path === '/manager/submissions') return synthetic && Boolean(source.managerQueue)
    if (path === '/admin/submissions') return synthetic && Boolean(source.administratorQueue)
    if (group === 'Administration') return Boolean(access?.administrator)
    if (path === '/manager/reviews') return Boolean(access?.managerReviews)
    if (path === '/manager') return synthetic || Boolean(access?.manager)
    if (group === 'My progress') return Boolean(personalService) && (path !== '/dashboard' || !synthetic)
    return synthetic || Boolean(access)
  })

  const landing = access?.administrator ? '/admin' : access?.manager ? '/manager' : access?.personal ? '/dashboard' : undefined
  const home = synthetic ? dashboard : landing ? <Navigate replace to={landing} />
    : workspace.state.kind === 'denied' ? <Navigate replace to="/access-denied" /> : locked
  const roles = [
    ...(access?.administrator ? ['Administrator'] as const : []),
    ...(access?.manager ? ['Manager'] as const : []),
    ...(access?.personal || synthetic ? ['Apprentice'] as const : []),
  ]
  const apprenticeManagement = access?.administrator && access.apprentices
  const academicAdministration = access?.administrator && access.academic
  const managerAdministration = access?.administrator && access.managers

  function action(type: SubmissionType, label: string) {
    return selfService ? <Panel title="Apprentice contributions">
      <Link to={`/self-service?type=${type}`}>{label}</Link>
    </Panel> : undefined
  }

  return (
    <Routes>
      <Route element={<AppLayout displayName={displayName} loadPhoto={access?.identity.loadPhoto} today={today} dataSource={source.kind}
        connected={Boolean(access)} visibleNavigation={visibleNavigation} roles={roles} />}>
        <Route index element={home} />
        {!synthetic && <Route path="dashboard" element={dashboard} />}
        {!synthetic && <Route path="access-denied" element={<WorkspaceMessage kind="denied" retry={workspace.retry} />} />}
        <Route path="academic" element={progress && personalService ? <><AcademicProgress progress={progress} />{action('academic', 'Record an assessment submission')}</> : progressMessage} />
        <Route path="deadlines" element={state.kind === 'ready' && personalService ? <><Deadlines {...state} />{action('milestone', 'Report progress or request completion')}</> : progressMessage} />
        <Route path="certifications" element={state.kind === 'ready' && personalService ? <><Certifications {...state} />{action('certification', 'Submit an achievement for verification')}</> : progressMessage} />
        <Route path="skills" element={progress && personalService ? <><Skills progress={progress} />{action('skill', 'Prepare skills evidence for review')}</> : progressMessage} />
        <Route path="reviews" element={state.kind === 'ready' && personalService ? <><Reviews {...state} />{action('reflection', 'Prepare a reflection for your review')}</> : progressMessage} />
        <Route path="self-service" element={state.kind === 'ready' && personalService
          ? <SelfServicePage {...state} service={selfService} refreshProgress={refresh} /> : progressMessage} />
        {synthetic && source.managerQueue && <Route path="manager/submissions" element={<ReviewQueue service={source.managerQueue} manager />} />}
        {synthetic && source.administratorQueue && <Route path="admin/submissions" element={<ReviewQueue service={source.administratorQueue} />} />}
        <Route path="manager" element={synthetic ? <Placeholder title="Manager dashboard"
          description="Manager profiles are available in Dataverse mode." /> : access?.manager
          ? <Workspace key="manager" identity={access.identity} load={access.manager} managerDrilldown={Boolean(access.managerProfile)} managerSkills={Boolean(access.managerSkills)} /> : locked} />
        {!synthetic && <Route path="manager/apprentices/:id" element={access?.managerProfile
          ? <ManagerApprenticePage read={access.managerProfile} reviewsAvailable={Boolean(access.managerReviews)} /> : locked} />}
        {!synthetic && <Route path="manager/apprentices/:id/certifications" element={access?.managerProfile
          ? <ManagerApprenticePage read={access.managerProfile} view="certifications" /> : locked} />}
        {!synthetic && <Route path="manager/skills" element={access?.managerSkills
          ? <ManagerSkills load={access.managerSkills} /> : locked} />}
        {!synthetic && <Route path="manager/apprentices/:id/skills" element={access?.managerProfile
          ? <ManagerApprenticePage read={access.managerProfile} view="skills" /> : locked} />}
        {!synthetic && <Route path="manager/reviews" element={access?.managerReviews
          ? <ReviewsPage key="manager-reviews" service={access.managerReviews} manager /> : locked} />}
        {!synthetic && <Route path="manager/apprentices/:id/reviews" element={access?.managerReviews
          ? <ReviewsPage key="manager-apprentice-reviews" service={access.managerReviews} manager /> : locked} />}
        {!synthetic && <Route path="admin" element={access?.administrator
          ? <Workspace key="administrator" identity={access.identity} load={access.administrator} administration /> : locked} />}
        {!synthetic && <Route path="admin/apprentices" element={apprenticeManagement
          ? <ApprenticeDirectory service={apprenticeManagement} /> : locked} />}
        {!synthetic && <Route path="admin/apprentices/new" element={apprenticeManagement
          ? <AddApprentice service={apprenticeManagement} /> : locked} />}
        {!synthetic && <Route path="admin/apprentices/:id" element={apprenticeManagement
          ? <ApprenticeProfilePage service={apprenticeManagement} /> : locked} />}
        {!synthetic && <Route path="admin/apprentices/:id/edit" element={apprenticeManagement
          ? <EditApprentice service={apprenticeManagement} /> : locked} />}
        {!synthetic && <Route path="admin/managers" element={managerAdministration
          ? <ManagersPage service={managerAdministration} /> : locked} />}
        {!synthetic && <Route path="admin/managers/:id" element={managerAdministration
          ? <ManagerProfilePage service={managerAdministration} /> : locked} />}
        {!synthetic && <Route path="admin/academic" element={academicAdministration
          ? <AcademicRecordsPage service={academicAdministration} /> : locked} />}
        {!synthetic && <Route path="admin/academic/new" element={academicAdministration?.provisioning
          ? <AddAssessmentPage provisioning={academicAdministration.provisioning} /> : locked} />}
        {!synthetic && <Route path="admin/academic/:id" element={academicAdministration
          ? <AssessmentPage key="detail" service={academicAdministration} /> : locked} />}
        {!synthetic && <Route path="admin/academic/:id/edit" element={academicAdministration
          ? <AssessmentPage key="edit" service={academicAdministration} edit /> : locked} />}
        {!synthetic && <Route path="admin/deadlines" element={access?.administrator && access.milestones
          ? <MilestonesPage service={access.milestones} /> : locked} />}
        {!synthetic && <Route path="admin/certifications" element={access?.administrator && access.certifications
          ? <CertificationsPage service={access.certifications} /> : locked} />}
        {!synthetic && <Route path="admin/skills" element={access?.administrator && access.skills
          ? <SkillsPage service={access.skills} /> : locked} />}
        {!synthetic && <Route path="admin/reviews" element={access?.administrator && access.adminReviews
          ? <ReviewsPage service={access.adminReviews} /> : locked} />}
        {!synthetic && navigation.filter(({ group, path }) =>
          group === 'Administration' && !['/admin', '/admin/apprentices', '/admin/managers', '/admin/academic', '/admin/deadlines', '/admin/certifications', '/admin/skills', '/admin/reviews'].includes(path),
        ).map(({ path, title }) => <Route path={path} key={path} element={access?.administrator
          ? <Placeholder title={title} description="This administration page is planned for a later increment." /> : locked} />)}
        <Route path="analytics" element={synthetic || access ? <Placeholder title="Analytics & reporting"
          description="Reporting is planned for a later phase." /> : locked} />
        <Route path="settings" element={synthetic || access ? <Placeholder title="Settings"
          description="No APSI settings are currently available." /> : locked} />
        <Route path="*" element={<Placeholder title="Page not found" description="Check the address or return to the dashboard." />} />
      </Route>
    </Routes>
  )
}
