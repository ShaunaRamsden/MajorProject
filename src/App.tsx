import { Navigate, Route, Routes } from 'react-router-dom'
import { navigation } from './config/navigation'
import { useProgress } from './hooks/useProgress'
import { useWorkspace } from './hooks/useWorkspace'
import { AppLayout } from './layouts/AppLayout'
import { AcademicProgress } from './pages/AcademicProgress'
import { Dashboard } from './pages/Dashboard'
import { Deadlines } from './pages/Deadlines'
import { Certifications, Reviews, Skills } from './pages/ProgressRecords'
import { Placeholder, ProgressMessage } from './pages/RouteMessages'
import { Workspace } from './pages/Workspace'
import { demoProgressService } from './services/demoProgressService'
import type { ProgressService } from './services/progressService'
import type { WorkspaceService } from './services/workspaceService'

const unavailableProgressService: ProgressService = {
  async getCurrentProgress() { return { kind: 'denied' } },
}

export default function App({ service, dataSource = 'synthetic', workspaceService }: {
  service?: ProgressService
  dataSource?: 'synthetic' | 'dataverse'
  workspaceService?: WorkspaceService
}) {
  const synthetic = dataSource === 'synthetic'
  const { state, retry } = useProgress(service ?? (synthetic ? demoProgressService : unavailableProgressService))
  const workspace = useWorkspace(synthetic ? undefined : workspaceService)
  const canManage = workspace.state.kind === 'ready' && workspace.state.apprentices.length > 0
  const canAdminister = workspace.state.kind === 'ready' && workspace.state.canAdminister
  const progress = state.kind === 'ready' ? state.progress : undefined
  const today = state.kind === 'ready' ? state.today : undefined
  const states = state.kind === 'ready' ? undefined : <ProgressMessage kind={state.kind} retry={retry} />
  const visibleNavigation = navigation.filter(({ path, group }) => {
    if (path === '/admin') return !synthetic && canAdminister
    if (path === '/manager') return synthetic || canManage
    if (group === 'My progress') return synthetic || Boolean(progress)
    return true
  })
  let home = state.kind === 'ready' ? <Dashboard {...state} /> : states
  if (!synthetic && (state.kind === 'empty' || state.kind === 'denied')) {
    if (canAdminister || canManage) home = <Navigate replace to={canAdminister ? '/admin' : '/manager'} />
    else if (state.kind === 'empty' && workspaceService &&
      (workspace.state.kind === 'loading' || workspace.state.kind === 'error' ||
        (workspace.state.kind === 'ready' && workspace.state.adminCheckFailed))) {
      home = <Workspace state={workspace.state} retry={workspace.retry} administration />
    }
  }

  return (
    <Routes>
      <Route element={<AppLayout apprentice={progress?.apprentice} today={today} dataSource={dataSource}
        visibleNavigation={visibleNavigation} />}>
        <Route index element={home} />
        <Route path="academic" element={progress ? <AcademicProgress progress={progress} /> : states} />
        <Route path="deadlines" element={state.kind === 'ready' ? <Deadlines {...state} /> : states} />
        <Route path="certifications" element={progress ? <Certifications progress={progress} /> : states} />
        <Route path="skills" element={progress ? <Skills progress={progress} /> : states} />
        <Route path="reviews" element={progress ? <Reviews progress={progress} /> : states} />
        <Route path="manager" element={synthetic ? <Placeholder title="Manager dashboard"
          description="Manager profiles are available in Dataverse mode." /> : workspaceService
          ? <Workspace state={workspace.state} retry={workspace.retry} />
          : <ProgressMessage kind="denied" retry={retry} />} />
        {!synthetic && <Route path="admin" element={workspaceService
          ? <Workspace state={workspace.state} retry={workspace.retry} administration />
          : <ProgressMessage kind="denied" retry={retry} />} />}
        <Route path="analytics" element={<Placeholder title="Analytics & reporting"
          description="Reporting is planned for a later phase." />} />
        <Route path="settings" element={<Placeholder title="Settings"
          description="The local apprentice demo has no configurable settings." />} />
        <Route path="*" element={<Placeholder title="Page not found" description="Check the address or return to the dashboard." />} />
      </Route>
    </Routes>
  )
}
