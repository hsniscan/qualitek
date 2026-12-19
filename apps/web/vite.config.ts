import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

const DEFAULT_WEB_PORT = 4700
const DEFAULT_API_PORT = 4710

// Ports come from the repo-root .env (see .env.example); the dev server proxies /api to the API.
const envDir = fileURLToPath(new URL('../..', import.meta.url))

function portFrom(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : fallback
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, envDir, ''), ...process.env }
  const apiTarget = `http://${env.API_HOST ?? '127.0.0.1'}:${String(portFrom(env.API_PORT, DEFAULT_API_PORT))}`
  const server = {
    host: '127.0.0.1',
    port: portFrom(env.WEB_PORT, DEFAULT_WEB_PORT),
    strictPort: true,
    proxy: { '/api': apiTarget },
  }
  return {
    envDir,
    plugins: [react()],
    server,
    preview: server,
    test: { environment: 'jsdom' },
  }
})
