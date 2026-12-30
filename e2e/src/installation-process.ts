// One installation: a scratch database, the API and the web server. It is a process of its own,
// so that it cleans up behind itself also when the test runner is ended by force: the channel to
// the runner closes then, and that is the signal to stop.
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createScratchDatabase, type ScratchDatabase } from '@qualitek/db/testing'
import { DATABASE_DIR, WEB_BUILD_VARIABLE } from './paths.ts'
import { archive, cutDemo, writeRecords, type CutDemo, type MadeRecords } from './records.ts'
import { startApi, startWeb, stop, twoFreePorts, untilReady, type Server } from './servers.ts'

/** What the installation says to the worker that started it. */
export type InstallationMessage =
  | { readonly kind: 'ready'; readonly origin: string }
  | { readonly kind: 'failed'; readonly message: string }
  /** The answer to `records`; null: they are there. */
  | { readonly kind: 'written'; readonly error: string | null }

/** What the worker asks of it. */
export type InstallationRequest =
  | 'close'
  | { readonly records: MadeRecords }
  /** The id of the project that is archived: the server has no request for it yet. */
  | { readonly archived: string }
  /** A server that is stopped while it fills a demo project leaves this behind. */
  | { readonly cut: CutDemo }

const label = process.argv[2] ?? 'installation'
/** Empty: the ready packages. */
const packages = process.argv[3] ?? ''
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
  servers = [
    startApi(label, { db: database, ports, origin, packages }),
    startWeb(label, build, ports),
  ]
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
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

async function write(request: Exclude<InstallationRequest, 'close'>): Promise<string | null> {
  if (database === undefined) return 'the installation has no database'
  const done =
    'records' in request
      ? writeRecords(database, request.records)
      : 'cut' in request
        ? cutDemo(database, request.cut)
        : archive(database, request.archived)
  return done.then(() => null, messageOf)
}

process.on('message', (request: InstallationRequest) => {
  if (request === 'close') void close(0)
  else {
    void write(request).then((error) => {
      say({ kind: 'written', error })
    })
  }
})

opening.then(
  (origin) => {
    say({ kind: 'ready', origin })
  },
  (error: unknown) => {
    say({ kind: 'failed', message: messageOf(error) })
    void close(1)
  },
)
