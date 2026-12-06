import { powerApps } from '@microsoft/power-apps-vite/plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'power-apps' ? [powerApps()] : [])],
  test: { environment: 'jsdom', setupFiles: ['./src/tests/setup.ts'] },
}))
