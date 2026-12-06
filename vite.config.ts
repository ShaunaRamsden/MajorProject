import { powerApps } from '@microsoft/power-apps-vite/plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode === 'synthetic') {
    throw new Error('Synthetic data is available only in the local development server.')
  }
  return {
    base: './',
    plugins: [react(), ...(command === 'serve' && mode === 'power-apps' ? [powerApps()] : [])],
    test: { environment: 'jsdom', setupFiles: ['./src/tests/setup.ts'] },
  }
})
