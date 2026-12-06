import { Route, Routes } from 'react-router-dom'
import { useProgress } from './hooks/useProgress'
import { AppLayout } from './layouts/AppLayout'
import { AcademicProgress } from './pages/AcademicProgress'
import { Dashboard } from './pages/Dashboard'
import { Deadlines } from './pages/Deadlines'
import { Certifications, Reviews, Skills } from './pages/ProgressRecords'
import { Placeholder, ProgressMessage } from './pages/RouteMessages'
import { demoProgressService } from './services/demoProgressService'
import type { ProgressService } from './services/progressService'

export default function App({ service = demoProgressService, dataSource = 'synthetic' }: {
  service?: ProgressService
  dataSource?: 'synthetic' | 'dataverse'
}) {
  const { state, retry } = useProgress(service)
  const progress = state.kind === 'ready' ? state.progress : undefined
  const today = state.kind === 'ready' ? state.today : undefined
  const states = state.kind === 'ready' ? undefined : <ProgressMessage kind={state.kind} retry={retry} />

  return (
    <Routes>
      <Route element={<AppLayout apprentice={progress?.apprentice} today={today} dataSource={dataSource} />}>
        <Route index element={state.kind === 'ready' ? <Dashboard {...state} /> : states} />
        <Route path="academic" element={progress ? <AcademicProgress progress={progress} /> : states} />
        <Route path="deadlines" element={state.kind === 'ready' ? <Deadlines {...state} /> : states} />
        <Route path="certifications" element={progress ? <Certifications progress={progress} /> : states} />
        <Route path="skills" element={progress ? <Skills progress={progress} /> : states} />
        <Route path="reviews" element={progress ? <Reviews progress={progress} /> : states} />
        <Route path="manager" element={<Placeholder title="Manager dashboard"
          description="This page is reserved for a future manager view. Manager access will depend on Microsoft sign-in and Dataverse permissions." />} />
        <Route path="analytics" element={<Placeholder title="Analytics & reporting"
          description="Reporting is planned for a later phase." />} />
        <Route path="settings" element={<Placeholder title="Settings"
          description="The local apprentice demo has no configurable settings." />} />
        <Route path="*" element={<Placeholder title="Page not found" description="Check the address or return to the dashboard." />} />
      </Route>
    </Routes>
  )
}
