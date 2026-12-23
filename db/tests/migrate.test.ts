// Acceptance 4: "Göçler boş veri tabanında baştan sona, sonra tekrar çalıştırıldığında hatasız geçer."
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  DEFAULT_MIGRATIONS_DIR,
  MigrationError,
  checksum,
  orderMigrationNames,
  pendingMigrations,
  readMigrations,
  SECRET_TABLES,
} from '../src/migrator.ts'
import { transactionControlStatements } from '../src/sql-scan.ts'
import { createEmptyScratchDatabase, withClient, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { migrate } from './helpers/shared-roles.ts'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MIGRATION_FILES = readdirSync(DEFAULT_MIGRATIONS_DIR).filter((f) => f.endsWith('.sql'))

/** Again when another test run on this server was changing the roles at the same moment. */
function runCli(
  database: string,
  attempts = 10,
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(
    process.execPath,
    ['--env-file-if-exists=.env', 'scripts/db-migrate.ts', '--database', database],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  )
  if (attempts > 1 && result.stderr.includes('tuple concurrently updated')) {
    return runCli(database, attempts - 1)
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

describe('migration file rules (no database)', () => {
  it('orders NNNN_name.sql files and ignores other files', () => {
    expect(orderMigrationNames(['0002_b.sql', 'README.md', '0001_a.sql'])).toEqual([
      '0001_a.sql',
      '0002_b.sql',
    ])
  })

  it('rejects a skipped number, a repeated number and a bad name', () => {
    expect(() => orderMigrationNames(['0001_a.sql', '0003_c.sql'])).toThrow(MigrationError)
    expect(() => orderMigrationNames(['0001_a.sql', '0001_b.sql'])).toThrow(MigrationError)
    expect(() => orderMigrationNames(['0001_Bad-Name.sql'])).toThrow(MigrationError)
  })

  it('reports an applied file whose checksum changed, or that disappeared', () => {
    const file = { name: '0001_a.sql', sql: 'select 1;', sha256: checksum('select 1;') }
    expect(pendingMigrations([file], new Map([['0001_a.sql', file.sha256]]))).toEqual([])
    expect(() => pendingMigrations([file], new Map([['0001_a.sql', 'other']]))).toThrow(
      /checksum differs/,
    )
    expect(() => pendingMigrations([], new Map([['0001_a.sql', file.sha256]]))).toThrow(
      /file is missing/,
    )
  })

  it('treats CRLF and LF copies of a file as the same', () => {
    expect(checksum('a;\r\nb;\r\n')).toBe(checksum('a;\nb;\n'))
  })

  it('refuses an application role that is the owner account', async () => {
    await expect(
      migrate({
        owner: { host: '127.0.0.1', port: 1, user: 'same', password: 'x', database: 'x' },
        app: { user: 'same', password: 'y' },
      }),
    ).rejects.toThrow(/APP_DB_USER/)
  })
})

describe('transaction control in a migration file (no database)', () => {
  it('finds top-level BEGIN, START TRANSACTION, COMMIT, END, ROLLBACK and ABORT', () => {
    expect(transactionControlStatements('create table t (id int); commit; select 1/0;')).toEqual([
      'COMMIT',
    ])
    expect(
      transactionControlStatements(
        'BEGIN;\nselect 1;\nStart Transaction;\nend;\n  rollback ;\nabort;\nCOMMIT AND CHAIN',
      ),
    ).toEqual(['BEGIN', 'START', 'END', 'ROLLBACK', 'ABORT', 'COMMIT'])
    expect(transactionControlStatements('select 1; /* c */ -- c\n commit')).toEqual(['COMMIT'])
  })

  it('ignores words inside comments, strings, quoted names and dollar-quoted bodies', () => {
    const sql = `
      -- commit;
      /* rollback; /* nested */ commit; */
      select 'a; commit; ''b''; end';
      select E'it\\'s; commit;';
      create table "commit" (id int);
      create function f() returns void language plpgsql as $fn$
      begin
        perform 1; commit;
      end
      $fn$;
      do $$ begin perform 1; end $$;
      select $1, a$b from t;
      select committed_at, ending from t;
    `
    expect(transactionControlStatements(sql)).toEqual([])
  })

  it('strips a leading UTF-8 BOM before scanning and before the checksum (L9)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qualitek-migrations-'))
    try {
      const body = 'create table t (id int);\n'
      writeFileSync(join(dir, '0001_bom.sql'), `\uFEFF${body}`)
      const [file] = await readMigrations(dir)
      expect(file?.sql).toBe(body)
      expect(file?.sha256).toBe(checksum(body))
      // Without the strip, the BOM glued to BEGIN would hide it from the scanner.
      writeFileSync(join(dir, '0001_bom.sql'), '\uFEFFbegin;\ncreate table t (id int);\n')
      await expect(readMigrations(dir)).rejects.toThrow(/0001_bom\.sql.*BEGIN/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('the checksums of the committed migration files have no BOM to strip', async () => {
    for (const file of await readMigrations(DEFAULT_MIGRATIONS_DIR)) {
      const raw = readFileSync(join(DEFAULT_MIGRATIONS_DIR, file.name), 'utf8')
      expect(raw.startsWith('\uFEFF'), file.name).toBe(false)
      expect(file.sha256, file.name).toBe(checksum(raw))
    }
  })

  it('a migration directory with a COMMIT is rejected before anything runs, naming the file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qualitek-migrations-'))
    try {
      writeFileSync(join(dir, '0001_half.sql'), 'create table t (id int);\ncommit;\nselect 1/0;\n')
      await expect(readMigrations(dir)).rejects.toThrow(/0001_half\.sql.*COMMIT/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('migrations on an empty database (A4)', () => {
  let db: ScratchDatabase

  beforeAll(async () => {
    db = await createEmptyScratchDatabase()
  })
  afterAll(() => teardown([], db))

  it('apply from scratch, then a second run applies nothing', async () => {
    expect(MIGRATION_FILES.length).toBeGreaterThan(0)
    const first = await db.migrate()
    expect(first.applied).toEqual(MIGRATION_FILES)
    expect(first.alreadyApplied).toBe(0)

    const second = await db.migrate()
    expect(second.applied).toEqual([])
    expect(second.alreadyApplied).toBe(MIGRATION_FILES.length)

    const recorded = await withClient(db.owner, (c) =>
      c.query<{ name: string }>('select name from schema_migration order by name'),
    )
    expect(recorded.rows.map((r) => r.name)).toEqual(MIGRATION_FILES)
  })

  it('the pnpm db:migrate script exits 0 with nothing to apply', () => {
    const result = runCli(db.name)
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/nothing to apply/)
  })

  it('a file containing its own COMMIT is refused and leaves nothing behind', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qualitek-migrations-'))
    try {
      cpSync(DEFAULT_MIGRATIONS_DIR, dir, { recursive: true })
      const name = `${String(MIGRATION_FILES.length + 1).padStart(4, '0')}_half_applied.sql`
      writeFileSync(join(dir, name), 'create table half_applied (id int);\ncommit;\nselect 1/0;\n')
      await expect(
        migrate({ owner: db.ownerConfig, app: db.settings.app, migrationsDir: dir }),
      ).rejects.toThrow(new RegExp(`${name}.*COMMIT`))
      const left = await withClient(db.owner, (c) =>
        c.query(
          `select (select count(*)::int from schema_migration where name = $1) as recorded,
                  to_regclass('half_applied') is not null as created`,
          [name],
        ),
      )
      expect(left.rows).toEqual([{ recorded: 0, created: false }])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('a failure says which value and what to do, and never what stands in a secret row', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qualitek-migrations-'))
    const name = `${String(MIGRATION_FILES.length + 1).padStart(4, '0')}_fails.sql`
    const failure = async (sql: string): Promise<string> => {
      writeFileSync(join(dir, name), sql)
      return migrate({ owner: db.ownerConfig, app: db.settings.app, migrationsDir: dir }).then(
        () => 'applied',
        (error: unknown) => (error as Error).message,
      )
    }
    const user = (email: string): string =>
      `insert into app_user (email, display_name, password_hash)
       values ('${email}', 'Kişi', 'MADE-UP-HASH');`
    try {
      cpSync(DEFAULT_MIGRATIONS_DIR, dir, { recursive: true })
      const same = await failure(
        `create table fails (number text); insert into fails values ('W01'), ('W01');
         create unique index fails_once on fails (number);`,
      )
      expect(same).toMatch(/fails_once[^\n]*\nayrıntı \/ detail: Key \(number\)=\(W01\)/)
      const told = await failure(
        `do $$ begin raise exception 'stopped' using detail = 'why', hint = 'what to do'; end $$;`,
      )
      expect(told).toMatch(/: stopped\nayrıntı \/ detail: why\nipucu \/ hint: what to do$/)
      // the address of a person, and a whole row
      const twice = await failure(user('gizli@example.test') + user('gizli@example.test'))
      expect(twice).toMatch(/app_user_email_key/)
      expect(twice).not.toMatch(/gizli|detail/)
      const row = await failure(
        `create table fails (secret text, n int not null); insert into fails values ('MADE-UP', null);`,
      )
      expect(row).toMatch(/null value in column "n"/)
      expect(row).not.toMatch(/MADE-UP|detail/)
      const check = await failure(
        `create table fails (secret text, n int check (n > 0)); insert into fails values ('MADE-UP', 0);`,
      )
      expect(check).toMatch(/fails_n_check/)
      expect(check).not.toMatch(/MADE-UP|detail/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('knows every table with a column for an address, a hash or a secret', async () => {
    const { rows } = await withClient(db.owner, (c) =>
      c.query<{ name: string }>(
        `select distinct table_name as name from information_schema.columns
          where table_schema = 'public' and column_name ~ '(mail|hash|secret|token|password)'
          order by 1`,
      ),
    )
    expect(rows.map(({ name }) => name)).toEqual(SECRET_TABLES.toSorted())
  })

  it('stops when an applied file was changed afterwards', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qualitek-migrations-'))
    try {
      cpSync(DEFAULT_MIGRATIONS_DIR, dir, { recursive: true })
      const first = MIGRATION_FILES[0] ?? ''
      writeFileSync(join(dir, first), '-- edited after it was applied\n', { flag: 'a' })
      await expect(
        migrate({ owner: db.ownerConfig, app: db.settings.app, migrationsDir: dir }),
      ).rejects.toThrow(/checksum differs/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('drop, recreate and migrate twice (A4)', () => {
  it('a dropped and recreated database migrates from scratch, then again without error', async () => {
    const first = await createEmptyScratchDatabase()
    await first.migrate()
    await first.drop()

    const again = await createEmptyScratchDatabase()
    try {
      expect((await again.migrate()).applied).toEqual(MIGRATION_FILES)
      expect((await again.migrate()).applied).toEqual([])
    } finally {
      await again.drop()
    }
  })

  it('two runners at once apply every file exactly once (advisory lock)', async () => {
    const db = await createEmptyScratchDatabase()
    try {
      const [a, b] = await Promise.all([db.migrate(), db.migrate()])
      const appliedTotal = [...a.applied, ...b.applied].toSorted()
      expect(appliedTotal).toEqual(MIGRATION_FILES)
    } finally {
      await db.drop()
    }
  })

  it('the command line runner migrates a fresh database and is then a no-op', async () => {
    const db = await createEmptyScratchDatabase()
    try {
      const first = runCli(db.name)
      expect(first.stderr).toBe('')
      expect(first.status).toBe(0)
      expect(first.stdout).toContain(MIGRATION_FILES[0])
      const second = runCli(db.name)
      expect(second.status).toBe(0)
      expect(second.stdout).toMatch(/nothing to apply/)
    } finally {
      await db.drop()
    }
  })
})
