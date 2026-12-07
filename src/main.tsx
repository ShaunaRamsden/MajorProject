import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import './tokens.css'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Application root is missing.')

const synthetic = import.meta.env.DEV && ['synthetic', 'synthetic-branded'].includes(import.meta.env.MODE)
const source = synthetic
  ? {
      kind: 'synthetic' as const,
      progress: {
        async getCurrentProgress() {
          const { demoProgressService } = await import('./services/demoProgressService')
          return demoProgressService.getCurrentProgress()
        },
      },
    }
  : {
      kind: 'dataverse' as const,
      workspace: {
        async getWorkspace() {
          const { dataverseWorkspaceService } = await import('./services/dataverseWorkspaceService')
          return dataverseWorkspaceService.getWorkspace()
        },
      },
    }

createRoot(root).render(
  <StrictMode>
    <HashRouter>
      <App source={source} />
    </HashRouter>
  </StrictMode>,
)
