// Applies db/migrations/NNNN_name.sql in order. Rules (db/migrations/README.md):
// - connects as the owner account; creates/updates the application roles first;
// - records each applied file in schema_migration (name, sha256, applied_at);
// - drops a leading UTF-8 BOM before scanning and before the checksum;
// - refuses files with top-level transaction control (BEGIN, COMMIT, ...): see sql-scan.ts;
// - applies each pending file in its own transaction;
// - holds an advisory lock so two runners on the same database cannot interleave;
// - refuses to continue when an applied file changed or disappeared;
// - does nothing when every file is applied.
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { assertDistinctAppRole, ensureAppRoles } from './app-role.ts'
import type { AppRoleSettings, ConnectionConfig } from './config.ts'
import { transactionControlStatements } from './sql-scan.ts'

export const DEFAULT_MIGRATIONS_DIR: string = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'migrations',
)

// Arbitrary constant; the lock is scoped to the current database.
const ADVISORY_LOCK_KEY = 7_412_002

const FILE_PATTERN = /^(\d{4})_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/

export class MigrationError extends Error {
  override readonly name = 'MigrationError'
}

export interface MigrationFile {
  readonly name: string
  readonly sha256: string
  readonly sql: string
}

export interface MigrateOptions {
  readonly owner: ConnectionConfig
  readonly app: AppRoleSettings
  readonly migrationsDir?: string
}

export interface MigrateResult {
  readonly applied: readonly string[]
  readonly alreadyApplied: number
}

/** Line endings are normalised so a CRLF checkout does not look like a changed file. */
export function checksum(sql: string): string {
  return createHash('sha256').update(sql.replace(/\r\n/g, '\n'), 'utf8').digest('hex')
}

/**
 * Validates the file names: every .sql file follows NNNN_snake_case.sql, numbers start at 0001,
 * none is skipped and none repeats. Other files (README.md) are ignored.
 */
export function orderMigrationNames(fileNames: readonly string[]): readonly string[] {
  const sqlFiles = fileNames.filter((name) => name.endsWith('.sql')).toSorted()
  const problems: string[] = []
  sqlFiles.forEach((name, index) => {
    const match = FILE_PATTERN.exec(name)
    if (match === null) {
      problems.push(`${name}: ad NNNN_kisa_aciklama.sql biçiminde değil / bad file name`)
      return
    }
    const expected = String(index + 1).padStart(4, '0')
    if (match[1] !== expected) {
      problems.push(`${name}: beklenen numara ${expected} / expected number ${expected}`)
    }
  })
  if (problems.length > 0) throw new MigrationError(problems.join('\n'))
  return sqlFiles
}

/**
 * A file must not control the transaction itself: the runner wraps each file in one transaction,
 * and a COMMIT inside it would leave the file half applied and unrecorded.
 */
export function assertNoTransactionControl(files: readonly MigrationFile[]): void {
  const problems = files.flatMap((file) => {
    const found = transactionControlStatements(file.sql)
    return found.length === 0
      ? []
      : [
          `${file.name}: işlem denetimi deyimi içeriyor (${found.join(', ')}); çalıştırıcı her ` +
            'dosyayı kendi işleminde uygular / contains transaction control ' +
            `(${found.join(', ')}); the runner wraps each file in its own transaction`,
        ]
  })
  if (problems.length > 0) throw new MigrationError(problems.join('\n'))
}

/**
 * A leading UTF-8 byte order mark (U+FEFF) is dropped: glued to the first word it would hide a
 * BEGIN from the scanner. The checksum is computed on the text without it, so adding or removing
 * a BOM does not count as a change.
 */
export function stripBom(text: string): string {
  return text.startsWith('\uFEFF') ? text.slice(1) : text
}

export async function readMigrations(dir: string): Promise<readonly MigrationFile[]> {
  const names = orderMigrationNames(await readdir(dir))
  const files = await Promise.all(
    names.map(async (name) => {
      const sql = stripBom(await readFile(join(dir, name), 'utf8'))
      return { name, sha256: checksum(sql), sql }
    }),
  )
  assertNoTransactionControl(files)
  return files
}

/** Pending files, after checking that every applied file is still present and unchanged. */
export function pendingMigrations(
  files: readonly MigrationFile[],
  applied: ReadonlyMap<string, string>,
): readonly MigrationFile[] {
  const byName = new Map(files.map((file) => [file.name, file]))
  const problems: string[] = []
  for (const [name, sha256] of applied) {
    const file = byName.get(name)
    if (file === undefined) {
      problems.push(`${name}: uygulanmış ama dosyası yok / applied but the file is missing`)
    } else if (file.sha256 !== sha256) {
      problems.push(
        `${name}: uygulandıktan sonra değişmiş (sağlama toplamı farklı); düzeltmeyi yeni bir göçle ` +
          'yapın / changed after it was applied (checksum differs); write a new migration instead',
      )
    }
  }
  if (problems.length > 0) throw new MigrationError(problems.join('\n'))
  return files.filter((file) => !applied.has(file.name))
}

async function readApplied(client: pg.ClientBase): Promise<ReadonlyMap<string, string>> {
  await client.query(`
    create table if not exists schema_migration (
      name       text primary key,
      sha256     text not null,
      applied_at timestamptz not null default now()
    )`)
  const result = await client.query<{ name: string; sha256: string }>(
    'select name, sha256 from schema_migration order by name',
  )
  return new Map(result.rows.map((row) => [row.name, row.sha256]))
}

/**
 * Whose rows hold a password hash, a key, a session, an address or what a file is called: what an error says of them stays
 * out. The catalog is
 * asked for tables with such a column that are missing here (db/tests/migrate.test.ts).
 */
export const SECRET_TABLES: readonly string[] = [
  'account',
  'app_user',
  'app_session',
  'auth_throttle',
  'invitation',
  'import_mapping',
  'import_run',
]
/** Not null and check violations: their detail is the whole row, whatever stands in it. */
const WHOLE_ROW_CODES: readonly string[] = ['23502', '23514']

/**
 * What the runner tells its operator: the message, and on lines of their own the detail (which two
 * keys are the same) and the hint (what to do). It is the output of the owner's account, on a
 * terminal or in the log of an installation, so values of other columns and of the tables above are
 * left out of it.
 */
export function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const { code = '', table = '', detail, hint } = error as Partial<pg.DatabaseError>
  const tellsRow = WHOLE_ROW_CODES.includes(code) || SECRET_TABLES.includes(table)
  return [
    error.message,
    ...(detail === undefined || tellsRow ? [] : [`ayrıntı / detail: ${detail}`]),
    ...(hint === undefined ? [] : [`ipucu / hint: ${hint}`]),
  ].join('\n')
}

async function applyOne(client: pg.ClientBase, file: MigrationFile): Promise<void> {
  try {
    await client.query('begin')
    // No parameters: the simple query protocol runs every statement in the file.
    await client.query(file.sql)
    await client.query('insert into schema_migration (name, sha256) values ($1, $2)', [
      file.name,
      file.sha256,
    ])
    await client.query('commit')
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw new MigrationError(`${file.name} uygulanamadı / failed: ${describeFailure(error)}`)
  }
}

export async function migrate(options: MigrateOptions): Promise<MigrateResult> {
  assertDistinctAppRole(options.app, options.owner.user)
  const files = await readMigrations(options.migrationsDir ?? DEFAULT_MIGRATIONS_DIR)
  const client = new pg.Client({ ...options.owner, connectionTimeoutMillis: 5000 })
  await client.connect()
  try {
    await client.query('select pg_advisory_lock($1)', [ADVISORY_LOCK_KEY])
    try {
      await ensureAppRoles(client, options.app)
      const applied = await readApplied(client)
      const pending = pendingMigrations(files, applied)
      for (const file of pending) await applyOne(client, file)
      return { applied: pending.map((file) => file.name), alreadyApplied: applied.size }
    } finally {
      await client.query('select pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY])
    }
  } finally {
    await client.end()
  }
}
