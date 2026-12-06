import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Application root is missing.')

const source = import.meta.env.VITE_APSI_DATA_SOURCE ?? 'synthetic'
if (source !== 'synthetic' && source !== 'dataverse') throw new Error('Invalid APSI data source configuration.')

const service = source === 'dataverse'
  ? {
      async getCurrentProgress() {
        const { dataverseProgressService } = await import('./services/dataverseProgressService')
        return dataverseProgressService.getCurrentProgress()
      },
    }
  : undefined
const workspaceService = source === 'dataverse'
  ? {
      async getWorkspace() {
        const { dataverseWorkspaceService } = await import('./services/dataverseWorkspaceService')
        return dataverseWorkspaceService.getWorkspace()
      },
    }
  : undefined

createRoot(root).render(
  <StrictMode>
    <HashRouter>
      <App service={service} dataSource={source} workspaceService={workspaceService} />
    </HashRouter>
  </StrictMode>,
)
