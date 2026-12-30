// A scratch database per test file: created with a unique name, migrated with the real runner,
// dropped afterwards. The developer's database is never touched.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import pg from 'pg'
import { ownerConnection, readAppRoleSettings, readOwnerSettings } from '../config.ts'
import type { AppRoleSettings, ConnectionConfig, OwnerSettings } from '../config.ts'
import { migrate } from '../migrator.ts'

const ROOT_ENV = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.env')

/** Root .env merged under the process environment (the environment wins, as with --env-file). */
export function testEnv(): Readonly<Record<string, string | undefined>> {
  const fromFile = existsSync(ROOT_ENV) ? parseEnv(readFileSync(ROOT_ENV, 'utf8')) : {}
  return { ...fromFile, ...process.env }
}

export interface Settings {
  readonly owner: OwnerSettings
  readonly app: AppRoleSettings
}

export function settings(): Settings {
  const env = testEnv()
  return { owner: readOwnerSettings(env), app: readAppRoleSettings(env) }
}

function unreachable(owner: OwnerSettings, error: unknown): Error {
  const reason = error instanceof Error ? error.message : String(error)
  return new Error(
    `Veri tabanı testleri PostgreSQL'e ulaşamadı (${owner.host}:${String(owner.port)}): ${reason}. ` +
      'Önce `pnpm db:up` çalıştırın. / Database tests could not reach PostgreSQL; run `pnpm db:up`.',
  )
}

/** Runs one statement on the maintenance database (POSTGRES_DB) as the owner. */
async function onMaintenance(owner: OwnerSettings, sql: string): Promise<void> {
  const client = new pg.Client({ ...owner, connectionTimeoutMillis: 5000 })
  try {
    await client.connect()
  } catch (error) {
    throw unreachable(owner, error)
  }
  try {
    await client.query(sql)
  } finally {
    await client.end()
  }
}

const ROLE_ATTEMPTS = 20
const ROLE_WAIT_MS = 150

/**
 * Two runs changed the same role at once (PostgreSQL has no code of its own for it), or the real
 * application role has a temporary table open in another run's database: the runner counts what
 * the role owns on the whole server. A test of that refusal uses a throwaway role. And on a new
 * server two runs can both find no role and both create it, or both add it to the group.
 */
const isRoleCollision = (error: unknown): boolean =>
  error instanceof Error &&
  (error.message === 'tuple concurrently updated' ||
    /unique constraint "pg_auth(id|_members)_/.test(error.message) ||
    /^role "[^"]+" already exists$/.test(error.message) ||
    (error.message.includes('owns objects') && error.message.includes(settings().app.user)))

/**
 * Roles belong to the whole server, so another test run on it can be changing them at the same
 * moment; the runner's own lock covers one database only. Repeating is safe: applied migrations
 * are skipped. Every other error is the caller's.
 */
export async function pastRoleCollisions<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work()
    } catch (error) {
      if (!isRoleCollision(error) || attempt >= ROLE_ATTEMPTS) throw error
      await sleep(Math.random() * ROLE_WAIT_MS)
    }
  }
}

export interface ScratchDatabase {
  readonly name: string
  readonly settings: Settings
  readonly ownerConfig: ConnectionConfig
  readonly appConfig: ConnectionConfig
  /** Connects as the owner. The caller ends the client (or uses withClient). */
  readonly owner: () => Promise<pg.Client>
  /** Connects as the application role. */
  readonly app: () => Promise<pg.Client>
  readonly migrate: () => ReturnType<typeof migrate>
  readonly drop: () => Promise<void>
}

export async function createEmptyScratchDatabase(): Promise<ScratchDatabase> {
  const s = settings()
  const name = `qualitek_test_${randomBytes(6).toString('hex')}`
  await onMaintenance(s.owner, `create database ${name}`)
  const ownerConfig = ownerConnection(s.owner, name)
  const appConfig: ConnectionConfig = { ...ownerConfig, user: s.app.user, password: s.app.password }
  const connect = async (config: ConnectionConfig): Promise<pg.Client> => {
    const client = new pg.Client(config)
    await client.connect()
    return client
  }
  return {
    name,
    settings: s,
    ownerConfig,
    appConfig,
    owner: () => connect(ownerConfig),
    app: () => connect(appConfig),
    migrate: () => pastRoleCollisions(() => migrate({ owner: ownerConfig, app: s.app })),
    drop: () => onMaintenance(s.owner, `drop database if exists ${name} with (force)`),
  }
}

export async function createScratchDatabase(): Promise<ScratchDatabase> {
  const db = await createEmptyScratchDatabase()
  try {
    await db.migrate()
  } catch (error) {
    await db.drop()
    throw error
  }
  return db
}

export async function withClient<T>(
  connect: () => Promise<pg.Client>,
  body: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = await connect()
  try {
    return await body(client)
  } finally {
    await client.end()
  }
}

/**
 * Runs `body` with one trigger of the table switched off, as the owner and in one transaction, and
 * switches it on again. For a setting a test needs and the database refuses, such as a row of an
 * ordinary project that is gone (0038).
 */
export async function withoutTrigger(
  owner: pg.ClientBase,
  table: string,
  trigger: string,
  body: () => Promise<unknown>,
): Promise<void> {
  await owner.query('begin')
  try {
    await owner.query(`alter table ${table} disable trigger ${trigger}`)
    await body()
    await owner.query(`alter table ${table} enable always trigger ${trigger}`)
    await owner.query('commit')
  } catch (error) {
    await owner.query('rollback')
    throw error
  }
}

/** Deletes rows of a project that is not being purged. */
export const deleteBehindGuard = (
  owner: pg.ClientBase,
  table: string,
  where: string,
  values: readonly unknown[],
): Promise<void> =>
  withoutTrigger(owner, table, 'project_rows_delete_guard', () =>
    owner.query(`delete from ${table} where ${where}`, [...values]),
  )

/**
 * afterAll body for a test file: closes the clients and drops the scratch database. Each is
 * optional because beforeAll may have failed before creating it (for example when PostgreSQL is
 * unreachable); then only what exists is closed, and the run fails with beforeAll's own message
 * instead of a TypeError from the teardown.
 */
export async function teardown(
  clients: readonly (pg.Client | undefined)[],
  db: ScratchDatabase | undefined,
): Promise<void> {
  for (const client of clients) {
    if (client !== undefined) await client.end()
  }
  if (db !== undefined) await db.drop()
}

export interface Session {
  readonly accountId: string | null
  readonly projectId: string | null
}

/**
 * Runs body in a transaction whose app.account_id / app.project_id are set as given (null leaves
 * a setting unset), then rolls back so the checks never change the seeded data.
 */
export async function inSession<T>(
  client: pg.ClientBase,
  session: Session,
  body: () => Promise<T>,
): Promise<T> {
  await client.query('begin')
  try {
    if (session.accountId !== null) {
      await client.query(`select set_config('app.account_id', $1, true)`, [session.accountId])
    }
    if (session.projectId !== null) {
      await client.query(`select set_config('app.project_id', $1, true)`, [session.projectId])
    }
    return await body()
  } finally {
    await client.query('rollback')
  }
}

export interface Outcome {
  readonly ok: boolean
  readonly rowCount: number
  readonly code: string | undefined
  readonly message: string | undefined
}

/** Runs one statement inside a savepoint and reports success or the error code. */
export async function attempt(
  client: pg.ClientBase,
  sql: string,
  values: readonly unknown[] = [],
): Promise<Outcome> {
  await client.query('savepoint attempt')
  try {
    const result = await client.query(sql, [...values])
    await client.query('release savepoint attempt')
    return { ok: true, rowCount: result.rowCount ?? 0, code: undefined, message: undefined }
  } catch (error) {
    await client.query('rollback to savepoint attempt')
    const { code, message } = error as { code?: string; message?: string }
    return { ok: false, rowCount: 0, code, message }
  }
}

/** PostgreSQL error codes the tests expect. */
export const PG = {
  insufficientPrivilege: '42501',
  foreignKeyViolation: '23503',
  uniqueViolation: '23505',
  checkViolation: '23514',
  notNullViolation: '23502',
  /** Raised by the triggers (db/migrations/README.md): a rule broken, not a missing privilege. */
  appendOnly: 'QK001',
  frozenRow: 'QK002',
  writeOnce: 'QK003',
  /** The answer needs a snapshot taken after a lock: READ COMMITTED only. */
  readCommittedRequired: 'QK012',
  installRule: 'QK013',
  /** The last active owner of an account cannot be taken away (0011). */
  lastOwner: 'QK014',
  /** One person approves one record for one party (0019). */
  twoParties: 'QK015',
  /** The point's attempt was rejected or revoked (0019). */
  closedAttempt: 'QK016',
  /** A change that is not about its own record, or whose operation names no version (0026). */
  notOfTheRecord: 'QK020',
} as const
