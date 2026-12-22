// One installation: a scratch database, the API and the web server. It is a process of its own,
// so that it cleans up behind itself also when the test runner is ended by force: the channel to
// the runner closes then, and that is the signal to stop.
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createScratchDatabase, type ScratchDatabase } from '@qualitek/db/testing'
import { DATABASE_DIR, WEB_BUILD_VARIABLE } from './paths.ts'
import { startApi, startWeb, stop, twoFreePorts, untilReady, type Server } from './servers.ts'

/** What the installation says to the worker that started it. */
export type InstallationMessage =
  | { readonly kind: 'ready'; readonly origin: string }
  | { readonly kind: 'failed'; readonly message: string }

const label = process.argv[2] ?? 'installation'
let database: ScratchDatabase | undefined
let servers: readonly Server[] = []

const say = (message: InstallationMessage): void => {
  if (process.connected) process.send?.(message)
}

const noteOf = ({ name }: ScratchDatabase): string => join(DATABASE_DIR, name)

async function open(): Promise<string> {
  const build = process.env[WEB_BUILD_VARIABLE]
  if (build === undefined) throw new Error(`${WEB_BUILD_VARIABLE} is not set`)
  database = await createScratchDatabase()
  // Only of use after the whole process tree was ended by force: then the database stays.
  await writeFile(noteOf(database), `${label}\n`)
  const [api, web] = await twoFreePorts()
  const ports = { api, web }
  const origin = `http://localhost:${String(web)}`
  servers = [startApi(label, database, ports, origin), startWeb(label, build, ports)]
  await untilReady(ports, origin, servers)
  return origin
}

const opening = open()

let closing = false
async function close(code: number): Promise<void> {
  if (closing) return
  closing = true
  // What is still being opened is waited for: it could not be found and closed otherwise.
  await opening.catch(() => undefined)
  try {
    await Promise.all(servers.map(stop))
  } finally {
    if (database !== undefined) {
      await database.drop()
      await rm(noteOf(database), { force: true })
    }
  }
  process.exit(code)
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => void close(0))
}
process.on('disconnect', () => void close(0))
process.on('message', () => void close(0))

opening.then(
  (origin) => {
    say({ kind: 'ready', origin })
  },
  (error: unknown) => {
    say({ kind: 'failed', message: error instanceof Error ? error.message : String(error) })
    void close(1)
  },
)
