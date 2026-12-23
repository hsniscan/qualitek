// The two servers of an installation, started as they are started in use: the built API with
// only its own settings, and the built web app that passes /api on to it.
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, openSync, readFileSync } from 'node:fs'
import { connect, createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import type { ScratchDatabase } from '@qualitek/db/testing'
import { toolOf } from './build.ts'
import { API_DIR, LOG_DIR, WEB_DIR } from './paths.ts'

const START_LIMIT_MS = 40_000
const STOP_LIMIT_MS = 5_000
const POLL_MS = 100

export interface Server {
  readonly name: string
  readonly child: ChildProcess
  readonly logFile: string
}

/** What a program needs from the computer it runs on; nothing of .env reaches the API unnamed. */
const SYSTEM_VARIABLES = ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']

function systemEnv(): Record<string, string> {
  return Object.fromEntries(
    SYSTEM_VARIABLES.flatMap((name) => {
      const value = process.env[name]
      return value === undefined ? [] : [[name, value]]
    }),
  )
}

/**
 * Two free ports, asked for together so that they differ. The operating system gives them from
 * its own range (above 32768), far from the ports of a development server.
 */
export async function twoFreePorts(): Promise<readonly [number, number]> {
  const hold = async (host: string): Promise<{ port: number; free: () => Promise<void> }> => {
    const server = createServer()
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, host, resolve)
    })
    const { port } = server.address() as AddressInfo
    return {
      port,
      free: () =>
        new Promise((resolve) => {
          server.close(() => {
            resolve()
          })
        }),
    }
  }
  const held = await Promise.all([hold('127.0.0.1'), hold('localhost')])
  await Promise.all(held.map(({ free }) => free()))
  return [held[0].port, held[1].port]
}

function start(
  name: string,
  cwd: string,
  args: readonly string[],
  env: Readonly<Record<string, string>>,
): Server {
  const logFile = join(LOG_DIR, `${name}.log`)
  const log = openSync(logFile, 'a')
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...systemEnv(), ...env },
    stdio: ['ignore', log, log],
    windowsHide: true,
  })
  closeSync(log)
  return { name, child, logFile }
}

export interface Ports {
  readonly api: number
  readonly web: number
}

interface ApiSettings {
  readonly db: ScratchDatabase
  readonly ports: Ports
  readonly origin: string
  /** Empty: the ready packages. */
  readonly packages: string
}

/** The API's own settings. No limit and no rule is changed: what is not named has its default. */
export function startApi(label: string, { db, ports, origin, packages }: ApiSettings): Server {
  const { host, port, user, password, database } = db.appConfig
  return start(`${label}-api`, API_DIR, ['dist/main.js'], {
    NODE_ENV: 'production',
    API_HOST: '127.0.0.1',
    API_PORT: String(ports.api),
    LOG_LEVEL: 'warn',
    APP_DB_HOST: host,
    APP_DB_PORT: String(port),
    APP_DB_NAME: database,
    APP_DB_USER: user,
    APP_DB_PASSWORD: password,
    APP_ORIGIN: origin,
    APP_SECRET: randomBytes(32).toString('hex'),
    ...(packages === '' ? {} : { PACKAGES_DIR: packages }),
  })
}

export function startWeb(label: string, build: string, ports: Ports): Server {
  const vite = toolOf(WEB_DIR, 'vite', 'bin/vite.js')
  // Vite lets one preview of a project run at a time, against starting it twice by accident. Here
  // several run on purpose, each on its own port, and none of them writes to the build they share.
  const args = [vite, 'preview', '--outDir', build, '--bypass-lock']
  return start(`${label}-web`, WEB_DIR, args, {
    API_HOST: '127.0.0.1',
    API_PORT: String(ports.api),
    WEB_PORT: String(ports.web),
  })
}

const isRunning = ({ child }: Server): boolean =>
  child.exitCode === null && child.signalCode === null

/** Waits until the API, asked through the web server as a browser asks, says the database is up. */
export async function untilReady(
  { api }: Ports,
  origin: string,
  servers: readonly Server[],
): Promise<void> {
  const deadline = Date.now() + START_LIMIT_MS
  for (;;) {
    const stopped = servers.find((server) => !isRunning(server))
    if (stopped !== undefined || Date.now() > deadline) {
      const logs = servers.map(({ name, logFile }) => `${name}:\n${readFileSync(logFile, 'utf8')}`)
      throw new Error(`Sunucular açılmadı / the servers did not start\n${logs.join('\n')}`)
    }
    // The API first: the web server would log every question it cannot pass on.
    if ((await listens(api)) && (await answers(origin))) return
    await sleep(POLL_MS)
  }
}

const listens = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1')
    const end = (listening: boolean) => (): void => {
      socket.destroy()
      resolve(listening)
    }
    socket.once('connect', end(true))
    socket.once('error', end(false))
  })

async function answers(origin: string): Promise<boolean> {
  try {
    const response = await fetch(`${origin}/api/health`)
    return response.ok && (await response.text()).includes('"database":"up"')
  } catch {
    return false // not listening yet
  }
}

/** Ends the process and waits for it; one that does not listen is ended by force. */
export async function stop({ child }: Server): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return
  const gone = new Promise<void>((resolve) => {
    child.once('exit', () => {
      resolve()
    })
  })
  child.kill('SIGTERM')
  const force = setTimeout(() => child.kill('SIGKILL'), STOP_LIMIT_MS)
  await gone
  clearTimeout(force)
}
