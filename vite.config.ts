import { fileURLToPath } from 'node:url'
import { brandingPlugin } from './build/branding'
import { powerApps } from '@microsoft/power-apps-vite/plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ command, mode }) => {
  const privateBuild = mode === 'power-apps-branded'
  const privatePreview = mode === 'synthetic-branded'
  if (command === 'build' && (mode === 'synthetic' || privatePreview)) {
    throw new Error('Synthetic data is available only in the local development server.')
  }
  return {
    base: './',
    publicDir: false,
    server: { fs: { deny: ['**/.env*', '**/.git/**', '**/*.{crt,pem}', '**/.branding.local.json', '**/.branding/**', '**/docs/**', '**/dist-branded/**'] } },
    build: { outDir: privateBuild ? 'dist-branded' : 'dist', emptyOutDir: true },
    plugins: [
      react(),
      brandingPlugin({ privateBrand: privateBuild || privatePreview, dev: command === 'serve', root }),
      ...(command === 'serve' && (mode === 'power-apps' || privateBuild) ? [powerApps()] : []),
    ],
    test: { environment: 'jsdom', setupFiles: ['./src/tests/setup.ts'] },
  }
})
