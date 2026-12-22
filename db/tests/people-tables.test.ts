// What 0013_invitation_tables.sql promises about the rows (decision 0013 §2, §4, §9, §11): the
// constraints of an invitation, the one unclosed invitation per address, the frozen row and the one
// exception for hiding an address, party names, membership operations, what the application role may
// still do, and that a database with invitations stops the migration.
import { randomBytes, randomUUID } from 'node:crypto'
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { labelAccepted } from '../src/auth-rules.ts'
import { DEFAULT_MIGRATIONS_DIR } from '../src/migrator.ts'
import { migrate } from './helpers/shared-roles.ts'
import {
  PG,
  attempt,
  createEmptyScratchDatabase,
  createScratchDatabase,
  inSession,
  teardown,
  withClient,
} from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { newFirm } from './helpers/membership.ts'
import { buildRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let t: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  t = await seedTenant(owner)
})

afterAll(() => teardown([app, owner], db))

const DAY = 86_400_000
const inDays = (days: number): Date => new Date(Date.now() + days * DAY)

/** Runs body as the owner and undoes everything it wrote. */
async function undone<T>(body: () => Promise<T>): Promise<T> {
  await owner.query('begin')
  try {
    return await body()
  } finally {
    await owner.query('rollback')
  }
}

/** Inserts an invitation as the owner; the code of the error, or 'ok'. */
async function insert(over: Row = {}): Promise<{ id: string; code: string }> {
  const row = { ...(await buildRow(owner, 'invitation', t)), ...over }
  const result = await attempt(owner, ...insertStatement(owner, 'invitation', row))
  return { id: String(row['id']), code: result.code ?? 'ok' }
}

const accepted = (): Row => ({ accepted_at: new Date(), accepted_by: t.userId })
const revoked = (): Row => ({ revoked_at: new Date(), revoked_by: t.userId })
const hidden = (): Row => ({ email: null, email_hidden_at: new Date() })

describe('the constraints of an invitation', () => {
  it.each<[string, () => Row, string]>([
    ['a valid row', () => ({}), 'ok'],
    ['no key', () => ({ token_hash: null }), PG.notNullViolation],
    ['a short key', () => ({ token_hash: randomBytes(31) }), PG.checkViolation],
    ['a long key', () => ({ token_hash: randomBytes(33) }), PG.checkViolation],
    ['no party', () => ({ party_id: null }), PG.notNullViolation],
    ['no role', () => ({ role_keys: [] }), PG.checkViolation],
    [
      'ten roles',
      () => ({ role_keys: Array.from({ length: 10 }, (_, i) => `r${String(i)}`) }),
      'ok',
    ],
    [
      'eleven roles',
      () => ({ role_keys: Array.from({ length: 11 }, (_, i) => `r${String(i)}`) }),
      PG.checkViolation,
    ],
    ['accepted without a person', () => ({ accepted_at: new Date() }), PG.checkViolation],
    ['a person who did not accept', () => ({ accepted_by: t.userId }), PG.checkViolation],
    ['withdrawn without a person', () => ({ revoked_at: new Date() }), PG.checkViolation],
    ['a person who did not withdraw', () => ({ revoked_by: t.userId }), PG.checkViolation],
    ['accepted and withdrawn', () => ({ ...accepted(), ...revoked() }), PG.checkViolation],
    ['accepted', accepted, 'ok'],
    ['withdrawn', revoked, 'ok'],
    ['no address, not hidden', () => ({ email: null }), PG.checkViolation],
    ['an address and hidden', () => ({ email_hidden_at: new Date() }), PG.checkViolation],
    ['hidden', hidden, 'ok'],
    ['hidden and accepted', () => ({ ...hidden(), ...accepted() }), PG.checkViolation],
    ['an address with a space before it', () => ({ email: ' a@example.test' }), PG.checkViolation],
    ['two @', () => ({ email: 'a@b@example.test' }), PG.checkViolation],
    ['a letter outside ASCII', () => ({ email: 'çağrı@example.test' }), PG.checkViolation],
    ['255 characters', () => ({ email: `a@${'b'.repeat(253)}` }), PG.checkViolation],
    ['upper case letters', () => ({ email: 'Davetli@Example.test' }), 'ok'],
    ["another project's party", () => ({ party_id: randomUUID() }), PG.foreignKeyViolation],
  ])('%s', async (_label, over, code) => {
    await undone(async () => {
      expect((await insert(over())).code).toBe(code)
    })
  })

  it('two invitations never share a key', async () => {
    await undone(async () => {
      const key = { token_hash: randomBytes(32) }
      expect((await insert(key)).code).toBe('ok')
      expect((await insert(key)).code).toBe(PG.uniqueViolation)
    })
  })

  it('one unclosed invitation per address and project, expired ones included', async () => {
    await undone(async () => {
      const email = 'Ayni.Kisi@example.test'
      const first = await insert({ email, expires_at: inDays(-1) })
      expect(first.code).toBe('ok')
      expect((await insert({ email: email.toLowerCase() })).code).toBe(PG.uniqueViolation)
      // Withdrawn, accepted and hidden ones are out of the way.
      await owner.query(
        'update invitation set revoked_at = now(), revoked_by = created_by where id = $1',
        [first.id],
      )
      expect((await insert({ email, ...accepted() })).code).toBe('ok')
      const third = await insert({ email, expires_at: inDays(-1) })
      expect(third.code).toBe('ok')
      await owner.query(
        'update invitation set email = null, email_hidden_at = now() where id = $1',
        [third.id],
      )
      expect((await insert({ email })).code).toBe('ok')
      expect((await insert({ email })).code).toBe(PG.uniqueViolation)
      const other = await seedTenantInside(t)
      const elsewhere = { ...(await buildRow(owner, 'invitation', other)), email }
      expect(
        await attempt(owner, ...insertStatement(owner, 'invitation', elsewhere)),
      ).toMatchObject({ ok: true })
    })
  })
})

/** A second project of the same account with one party, inside the caller's transaction. */
async function seedTenantInside(at: Tenant): Promise<Tenant> {
  const projectId = randomUUID()
  await owner.query(
    'insert into project (id, account_id, name, created_by) values ($1, $2, $3, $4)',
    [projectId, at.accountId, 'Öteki Proje', at.userId],
  )
  const party = await buildRow(owner, 'party', { ...at, projectId })
  await owner.query(...insertStatement(owner, 'party', party))
  return { ...at, projectId, partyId: String(party['id']) }
}

describe('a closed invitation never changes (QK002)', () => {
  const HIDE = 'email = null, email_hidden_at = now()'
  const change = async (id: string, set: string): Promise<string> =>
    (await attempt(owner, `update invitation set ${set} where id = $1`, [id])).code ?? 'ok'

  /** Every column a hiding may not touch, with a value that fits the constraints. */
  const OTHERS: Readonly<Record<string, string>> = {
    id: 'gen_random_uuid()',
    role_keys: `array['other_role']`,
    expires_at: `expires_at + interval '1 day'`,
    created_at: `created_at + interval '1 day'`,
    created_by: '(select id from app_user where id <> invitation.created_by limit 1)',
    token_hash: `sha256('x')`,
    revoked_at: `coalesce(revoked_at, now()) + interval '1 second', revoked_by = created_by`,
    revoked_by: `(select id from app_user where id <> invitation.created_by limit 1),
                 revoked_at = coalesce(revoked_at, now())`,
    accepted_at: `now(), accepted_by = created_by`,
    accepted_by: `created_by, accepted_at = now()`,
    party_id: '(select id from party where id <> invitation.party_id limit 1)',
    account_id: '(select id from account where id <> invitation.account_id limit 1)',
    project_id: '(select id from project where id <> invitation.project_id limit 1)',
  }

  it('the list above names every column but the two of a hiding', async () => {
    const r = await owner.query<{ name: string }>(
      `select attname as name from pg_attribute
        where attrelid = 'invitation'::regclass and attnum > 0 and not attisdropped`,
    )
    const columns = r.rows.map((row) => row.name).toSorted()
    expect(columns).toEqual([...Object.keys(OTHERS), 'email', 'email_hidden_at'].toSorted())
  })

  it.each<[string, () => Row, string]>([
    ['withdrawn', revoked, 'ok'],
    ['withdrawn and expired', () => ({ ...revoked(), expires_at: inDays(-1) }), 'ok'],
    ['expired', () => ({ expires_at: inDays(-1) }), 'ok'],
    ['open', () => ({}), PG.frozenRow],
    ['accepted', accepted, PG.frozenRow],
    ['accepted and expired', () => ({ ...accepted(), expires_at: inDays(-1) }), PG.frozenRow],
  ])('hiding the address of one that is %s: %s', async (_label, over, code) => {
    await undone(async () => {
      const { id } = await insert(over())
      expect(await change(id, HIDE)).toBe(code)
      const r = await owner.query<{ hidden: boolean }>(
        'select email is null and email_hidden_at is not null as hidden from invitation where id = $1',
        [id],
      )
      expect(r.rows).toEqual([{ hidden: code === 'ok' }])
    })
  })

  it.each<[string, () => Row]>([
    ['withdrawn', revoked],
    ['expired', () => ({ expires_at: inDays(-1) })],
  ])('hiding changes nothing else (%s)', async (_label, over) => {
    // Another account, project, party and user, so the values above exist.
    await undone(async () => {
      const other = await seedTenantInside(t)
      expect(other.projectId).not.toBe(t.projectId)
      const { id } = await insert(over())
      for (const [column, value] of Object.entries(OTHERS)) {
        expect(await change(id, `${HIDE}, ${column} = ${value}`), column).toBe(PG.frozenRow)
      }
      expect(await change(id, 'email = null')).toBe(PG.frozenRow)
      expect(await change(id, 'email_hidden_at = now()')).toBe(PG.frozenRow)
      expect(await change(id, `email = 'x@example.test', email_hidden_at = now()`)).toBe(
        PG.frozenRow,
      )
      expect(await change(id, HIDE)).toBe('ok')
    })
  })

  it('a hidden address does not come back, and the row takes nothing more', async () => {
    await undone(async () => {
      const { id } = await insert({ expires_at: inDays(-1) })
      expect(await change(id, HIDE)).toBe('ok')
      for (const set of [
        `email = 'x@example.test', email_hidden_at = null`,
        'email_hidden_at = null',
        HIDE,
        `email_hidden_at = now() + interval '1 day'`,
        'revoked_at = now(), revoked_by = created_by',
        'expires_at = expires_at',
      ]) {
        expect(await change(id, set), set).toBe(PG.frozenRow)
      }
    })
  })

  it.each<[string, () => Row]>([
    ['accepted', accepted],
    ['withdrawn', revoked],
  ])('one that is %s takes no change at all, not even the same values', async (_label, over) => {
    await undone(async () => {
      const { id } = await insert(over())
      for (const set of [
        'expires_at = expires_at',
        `role_keys = array['other_role']`,
        'accepted_at = null, accepted_by = null, revoked_at = null, revoked_by = null',
      ]) {
        expect(await change(id, set), set).toBe(PG.frozenRow)
      }
    })
  })

  it('an unclosed one can be withdrawn or accepted, expired or not, but keeps its address', async () => {
    await undone(async () => {
      for (const expires_at of [inDays(7), inDays(-1)]) {
        const one = await insert({ expires_at })
        expect(await change(one.id, `email = 'baska@example.test'`)).toBe(PG.frozenRow)
        expect(await change(one.id, 'revoked_at = now(), revoked_by = created_by')).toBe('ok')
        const two = await insert({ expires_at })
        expect(await change(two.id, 'accepted_at = now(), accepted_by = created_by')).toBe('ok')
      }
    })
  })

  it('holds with session_replication_role = replica too', async () => {
    await undone(async () => {
      const { id } = await insert(revoked())
      await owner.query('set local session_replication_role = replica')
      expect(await change(id, 'expires_at = now()')).toBe(PG.frozenRow)
    })
  })
})

describe('parties', () => {
  const party = async (over: Row, project: Tenant = t): Promise<string> => {
    const row = { ...(await buildRow(owner, 'party', project)), ...over }
    return (await attempt(owner, ...insertStatement(owner, 'party', row))).code ?? 'ok'
  }

  it('a name is checked like the name of an account', async () => {
    const names = [
      'Örnek Taşeron A.Ş.',
      'x'.repeat(120),
      'x'.repeat(121),
      '',
      '   ',
      '...',
      ' Kenar',
      'Kenar ',
      'Sıfır\u200bGenişlik',
      '7',
    ]
    await undone(async () => {
      for (const name of names) {
        const allowed = labelAccepted(name, 120) && name === name.replace(/^ +| +$/g, '')
        expect(await party({ name }), JSON.stringify(name)).toBe(allowed ? 'ok' : PG.checkViolation)
      }
    })
  })

  it('a name is unique in its project, as it is written', async () => {
    await undone(async () => {
      expect(await party({ name: 'Örnek Taşeron' })).toBe('ok')
      expect(await party({ name: 'Örnek Taşeron' })).toBe(PG.uniqueViolation)
      expect(await party({ name: 'örnek taşeron' })).toBe('ok')
      expect(await party({ name: 'Örnek Taşeron' }, await seedTenantInside(t))).toBe('ok')
    })
  })
})

describe('membership operations', () => {
  it('kind membership and a detail; nobody but the owner changes the detail', async () => {
    const operation = { ...(await buildRow(owner, 'operation', t)), kind: 'membership' }
    await undone(async () => {
      const row = { ...operation, detail: { action: 'x' } }
      expect(await attempt(owner, ...insertStatement(owner, 'operation', row))).toMatchObject({
        ok: true,
      })
      const other = { ...operation, id: randomUUID(), kind: 'member' }
      expect(await attempt(owner, ...insertStatement(owner, 'operation', other))).toMatchObject({
        code: PG.checkViolation,
      })
    })
    await inSession(app, t, async () => {
      expect(
        await attempt(app, `update operation set detail = '{}' where id = $1`, [t.operationId]),
      ).toMatchObject({ code: PG.insufficientPrivilege })
    })
  })
})

describe('the application role', () => {
  it('reads invitations, parties and members of its project and writes none of them', async () => {
    await inSession(app, t, async () => {
      for (const table of ['invitation', 'party', 'project_member']) {
        const own = await app.query(`select id from ${table} where project_id = $1`, [t.projectId])
        expect(own.rowCount, table).toBeGreaterThan(0)
        // Asked in the catalog too: an invitation of the application would also fail in a constraint
        // whose function it may not run, with the same code.
        const may = await app.query<{ insert: boolean }>(
          `select has_table_privilege($1, 'INSERT') as insert`,
          [table],
        )
        expect(may.rows, table).toEqual([{ insert: false }])
        const row = await buildRow(owner, table, t)
        const refused = { ok: false, code: PG.insufficientPrivilege }
        expect(await attempt(app, ...insertStatement(app, table, row)), table).toMatchObject(
          refused,
        )
        for (const column of Object.keys(row)) {
          const sql = `update ${table} set ${column} = ${column} where project_id = $1`
          expect(await attempt(app, sql, [t.projectId]), sql).toMatchObject(refused)
        }
      }
    })
  })
})

describe('the migration on a database that holds an invitation', () => {
  it('stops and changes nothing', async () => {
    const NAME = '0013_invitation_tables.sql'
    const dir = await mkdtemp(join(tmpdir(), 'qualitek-migrations-'))
    const old = await createEmptyScratchDatabase()
    try {
      const names = (await readdir(DEFAULT_MIGRATIONS_DIR)).filter((n) => /^\d{4}_.*\.sql$/.test(n))
      expect(names).toContain(NAME)
      for (const name of names.filter((n) => n < NAME)) {
        await copyFile(join(DEFAULT_MIGRATIONS_DIR, name), join(dir, name))
      }
      const run = (): ReturnType<typeof migrate> =>
        migrate({ owner: old.ownerConfig, app: old.settings.app, migrationsDir: dir })
      await run()
      await withClient(old.owner, async (o) => {
        const at = await withClient(old.app, newFirm)
        await o.query(
          `with p as (
             insert into party (account_id, project_id, key, name, kind, created_by)
             values ($1, $2, 'p1', 'Taraf', 'client', $3) returning id)
           insert into invitation (account_id, project_id, email, role_keys, party_id, expires_at,
                                   created_by)
           select $1, $2, 'davetli@example.test', array['sample_role'], id, now(), $3 from p`,
          [at.accountId, at.projectId, at.boss.id],
        )
        const columns = async (): Promise<unknown> =>
          (
            await o.query(
              `select table_name, column_name, is_nullable from information_schema.columns
                where table_schema = 'public' order by 1, 2`,
            )
          ).rows
        const before = await columns()
        await copyFile(join(DEFAULT_MIGRATIONS_DIR, NAME), join(dir, NAME))
        await expect(run()).rejects.toThrow(/token_hash/)
        expect(await columns()).toEqual(before)
        // Without the row it goes through.
        await o.query('delete from invitation')
        await run()
        expect(await columns()).not.toEqual(before)
      })
    } finally {
      await old.drop()
      await rm(dir, { recursive: true, force: true })
    }
  })
})
