import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const DEFAULT_WEB_PORT = 4700
const DEFAULT_API_PORT = 4710

// Ports come from the repo-root .env (see .env.example); the dev server proxies /api to the API.
const envDir = fileURLToPath(new URL('../..', import.meta.url))

function portFrom(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : fallback
}

/** The Open Font License asks for its text to travel with every copy of the font. */
function fontLicence(): Plugin {
  return {
    name: 'qualitek:font-licence',
    apply: 'build',
    generateBundle() {
      const text = fileURLToPath(import.meta.resolve('@fontsource-variable/manrope/LICENSE'))
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/manrope-OFL.txt',
        source: readFileSync(text, 'utf8'),
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, envDir, ''), ...process.env }
  const apiTarget = `http://${env.API_HOST ?? '127.0.0.1'}:${String(portFrom(env.API_PORT, DEFAULT_API_PORT))}`
  const server = {
    // 'localhost' (not '127.0.0.1'): the API only accepts the configured site address
    // http://localhost:<port>, and on machines where localhost resolves to ::1 first a server
    // bound to 127.0.0.1 alone would not answer there. Still loopback only, never the network.
    host: 'localhost',
    port: portFrom(env.WEB_PORT, DEFAULT_WEB_PORT),
    strictPort: true,
    proxy: {
      // changeOrigin stays off: the API checks the browser's Host and Origin against the site
      // address, so the proxy must pass the Host header through unchanged.
      '/api': { target: apiTarget, changeOrigin: false },
    },
  }
  return {
    envDir,
    plugins: [react(), fontLicence()],
    server,
    preview: server,
    test: { environment: 'jsdom' },
  }
})
