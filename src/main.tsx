import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import type { AppSource } from './App'
import './tokens.css'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Application root is missing.')

const synthetic = import.meta.env.DEV && ['synthetic', 'synthetic-branded'].includes(import.meta.env.MODE)
const host = root

async function start() {
  let source: AppSource
  if (synthetic) {
    const demo = await import('./services/demoSelfService')
    source = { kind: 'synthetic', progress: demo.demoSelfServiceProgress, selfService: demo.demoSelfService,
      managerQueue: demo.demoManagerQueue, administratorQueue: demo.demoAdministratorQueue }
  } else {
    source = {
      kind: 'dataverse', workspace: {
        async getWorkspace() {
          const { dataverseWorkspaceService } = await import('./services/dataverseWorkspaceService')
          return dataverseWorkspaceService.getWorkspace()
        },
      },
    }
  }
  createRoot(host).render(
    <StrictMode>
      <HashRouter>
        <App source={source} />
      </HashRouter>
    </StrictMode>,
  )
}

void start()
