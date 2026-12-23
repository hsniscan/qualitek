// The caps of one person (0027, decision 0017 §8): a number on the person raises how many company
// accounts they may create and how many projects the accounts they created may hold, for them
// alone, and only the owner account writes it (`pnpm db:limits`). The ordinary caps are in
// accounts-cap.test.ts and accounts-create.test.ts.
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  ACCOUNTS_PER_USER,
  PROJECTS_PER_ACCOUNT,
  accountCreate,
  accountRow,
  addAccountMember,
  canCreateAccount,
  myAccounts,
  newAccount,
  newUserWithSession,
  projectCreate,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { codeOf } from './helpers/auth.ts'
import { LimitsError, PERSON_LIMIT_MAX, parseLimitsArgs } from '../src/person-limits.ts'
import { PG, createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

const ACCOUNTS = 3
const PROJECTS = 12

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

const setCaps = (user: User, accounts: number | null, projects: number | null): Promise<unknown> =>
  owner.query('update app_user set account_cap = $2, project_cap = $3 where id = $1', [
    user.id,
    accounts,
    projects,
  ])

async function entitled(): Promise<User> {
  const user = await newUserWithSession(app)
  await setCaps(user, ACCOUNTS, PROJECTS)
  return user
}

async function one<T>(sql: string, values: readonly unknown[]): Promise<T | undefined> {
  const r = await owner.query<{ value: T }>(sql, [...values])
  return r.rows[0]?.value
}

const capsOf = (user: User): Promise<unknown> =>
  one('select array[account_cap, project_cap] as value from app_user where id = $1', [user.id])
const accountsOf = (user: User): Promise<number | undefined> =>
  one('select count(*)::int as value from account where created_by = $1', [user.id])
const projectsIn = (accountId: string): Promise<number | undefined> =>
  one('select count(*)::int as value from project where account_id = $1', [accountId])

/** Brings the account to n projects without the function. */
async function fillTo(user: User, accountId: string, n: number): Promise<void> {
  const have = (await projectsIn(accountId)) ?? 0
  await owner.query(
    `insert into project (account_id, name, created_by)
     select $1, 'Dolgu ' || i, $2 from generate_series(1, $3) i`,
    [accountId, user.id, n - have],
  )
}

const openProject = async (user: User, accountId: string): Promise<string> =>
  (await projectCreate(app, user.token, accountId)).outcome

/** Asks and creates until refused: how many were created, the two functions agreeing each time. */
async function createUntilRefused(user: User): Promise<number> {
  for (let made = 0; ; made += 1) {
    const allowed = await canCreateAccount(app, user.token)
    const { outcome } = await accountCreate(app, user.token)
    expect(outcome).toBe(allowed === true ? 'created' : 'limit_reached')
    if (outcome !== 'created') return made
  }
}

/** n calls on connections of their own, at the same moment. */
async function parallel(
  n: number,
  call: (client: pg.Client) => Promise<{ outcome: string }>,
): Promise<readonly string[]> {
  return Promise.all(
    Array.from({ length: n }, () =>
      withClient(db.app, async (client) => (await call(client)).outcome),
    ),
  )
}

describe('a person without a number', () => {
  it('has the ordinary caps, and so has an account nobody created', async () => {
    const user = await newUserWithSession(app)
    expect(await capsOf(user)).toEqual([null, null])
    expect(await createUntilRefused(user)).toBe(ACCOUNTS_PER_USER)
    const [account] = await myAccounts(app, user.token)
    await fillTo(user, account?.account_id ?? '', PROJECTS_PER_ACCOUNT - 1)
    expect(await openProject(user, account?.account_id ?? '')).toBe('created')
    expect(await openProject(user, account?.account_id ?? '')).toBe('limit_reached')

    const orphan = randomUUID()
    await owner.query(`insert into account (id, name) values ($1, 'Örnek')`, [orphan])
    expect(await one('select app_project_cap($1) as value', [orphan])).toBe(PROJECTS_PER_ACCOUNT)
  })
})

describe('a person with a number', () => {
  it('creates accounts up to it; app_account_can_create and app_account_create agree', async () => {
    expect(await createUntilRefused(await entitled())).toBe(ACCOUNTS)
  })

  it('opens projects up to it, in the account of before and in a new one', async () => {
    const user = await newUserWithSession(app)
    const before = await newAccount(app, user)
    await fillTo(user, before, PROJECTS_PER_ACCOUNT)
    expect(await openProject(user, before)).toBe('limit_reached')
    await setCaps(user, ACCOUNTS, PROJECTS)
    const after = await newAccount(app, user)
    await fillTo(user, after, PROJECTS_PER_ACCOUNT)
    for (const account of [before, after]) {
      for (let i = PROJECTS_PER_ACCOUNT; i < PROJECTS; i += 1) {
        expect(await openProject(user, account)).toBe('created')
      }
      expect(await openProject(user, account)).toBe('limit_reached')
      expect(await projectsIn(account)).toBe(PROJECTS)
    }
  })

  it('back to the ordinary caps keeps every account and opens nothing new', async () => {
    const user = await entitled()
    const ids = [randomUUID(), randomUUID()]
    for (const id of ids) await accountCreate(app, user.token, 'Örnek', id)
    await fillTo(user, ids[0] ?? '', PROJECTS_PER_ACCOUNT + 1)
    await setCaps(user, null, null)
    for (const id of ids) {
      expect((await accountCreate(app, user.token, 'Örnek', id)).outcome).toBe('replayed')
    }
    expect(await myAccounts(app, user.token)).toHaveLength(ids.length)
    expect(await createUntilRefused(user)).toBe(0)
    expect(await openProject(user, ids[0] ?? '')).toBe('limit_reached')
    expect(await openProject(user, ids[1] ?? '')).toBe('created')
  })
})

describe('the right does not pass to anybody else', () => {
  it('an owner added to the account keeps the ordinary caps in what they create', async () => {
    const [boss, partner] = [await entitled(), await newUserWithSession(app)]
    const shared = await newAccount(app, boss)
    await addAccountMember(owner, shared, partner.id, 'owner')
    expect(await createUntilRefused(partner)).toBe(ACCOUNTS_PER_USER)
    const own = (await myAccounts(app, partner.token)).find((a) => a.account_id !== shared)
    await fillTo(partner, own?.account_id ?? '', PROJECTS_PER_ACCOUNT)
    expect(await openProject(partner, own?.account_id ?? '')).toBe('limit_reached')
    // The cap of an account is its creator's, whichever owner opens the project.
    await fillTo(boss, shared, PROJECTS_PER_ACCOUNT)
    expect(await openProject(partner, shared)).toBe('created')
  })

  it('the person with the right does not widen an account somebody else created', async () => {
    const [guest, boss] = [await entitled(), await newUserWithSession(app)]
    const account = await newAccount(app, boss)
    await addAccountMember(owner, account, guest.id, 'owner')
    await fillTo(boss, account, PROJECTS_PER_ACCOUNT)
    expect(await openProject(guest, account)).toBe('limit_reached')
    expect(await openProject(boss, account)).toBe('limit_reached')
    expect(await createUntilRefused(guest)).toBe(ACCOUNTS)
  })
})

describe('requests at the same moment', () => {
  it('do not pass the account cap of the person', async () => {
    const user = await entitled()
    await accountRow(owner, user.id)
    const outcomes = await parallel(ACCOUNTS + 5, (client) => accountCreate(client, user.token))
    expect(outcomes.filter((o) => o === 'created')).toHaveLength(ACCOUNTS - 1)
    expect(outcomes.filter((o) => o === 'limit_reached')).toHaveLength(6)
    expect(await accountsOf(user)).toBe(ACCOUNTS)
  })

  it('do not pass the project cap of the account', async () => {
    const user = await entitled()
    const account = await newAccount(app, user)
    await fillTo(user, account, PROJECTS - 2)
    const outcomes = await parallel(8, (client) => projectCreate(client, user.token, account))
    expect(outcomes.filter((o) => o === 'created')).toHaveLength(2)
    expect(outcomes.filter((o) => o === 'limit_reached')).toHaveLength(6)
    expect(await projectsIn(account)).toBe(PROJECTS)
  })

  it('an account waits for a change of the cap and is counted under the new one', async () => {
    const user = await entitled()
    await newAccount(app, user)
    await owner.query('begin')
    try {
      await setCaps(user, 1, null)
      await withClient(db.app, async (client) => {
        await client.query(`set lock_timeout = '300ms'`)
        const sql = `select * from app_account_create($1, $2, 'Örnek')`
        expect(await codeOf(client, sql, [user.token, randomUUID()])).toBe('55P03')
      })
      await owner.query('commit')
    } finally {
      await owner.query('rollback')
    }
    expect((await accountCreate(app, user.token)).outcome).toBe('limit_reached')
  })
})

describe('the application and the two columns', () => {
  it('can neither read nor write them, nor ask for the caps', async () => {
    const user = await entitled()
    for (const sql of [
      'select account_cap from app_user where id = $1',
      'select project_cap from app_user where id = $1',
      'update app_user set account_cap = 1000 where id = $1',
      'update app_user set project_cap = 1000 where id = $1',
      'insert into app_user (id, account_cap) values ($1, 1000)',
      'select app_account_cap($1)',
      'select app_project_cap($1)',
    ]) {
      expect(await codeOf(app, sql, [user.id]), sql).toBe(PG.insufficientPrivilege)
    }
    expect(await capsOf(user)).toEqual([ACCOUNTS, PROJECTS])
    const r = await owner.query(
      `select a.attname from pg_attribute a, unnest(array['select', 'insert', 'update']) as p(name)
        where a.attrelid = 'app_user'::regclass and a.attname in ('account_cap', 'project_cap')
          and has_column_privilege($1, a.attrelid, a.attnum, p.name)`,
      [db.settings.app.user],
    )
    expect(r.rows).toEqual([])
  })

  it('no function but the two caps names them', async () => {
    const r = await owner.query<{ name: string }>(
      `select proname as name from pg_proc
        where pronamespace = 'public'::regnamespace and prosrc ~ '\\m(account_cap|project_cap)\\M'
        order by 1`,
    )
    expect(r.rows.map((row) => row.name)).toEqual(['app_account_cap', 'app_project_cap'])
  })

  it(`take 1 to ${String(PERSON_LIMIT_MAX)}, nothing outside`, async () => {
    const user = await newUserWithSession(app)
    for (const column of ['account_cap', 'project_cap']) {
      const sql = `update app_user set ${column} = $2 where id = $1`
      for (const value of [-1, 0, PERSON_LIMIT_MAX + 1]) {
        expect(await codeOf(owner, sql, [user.id, value])).toBe(PG.checkViolation)
      }
      for (const value of [1, PERSON_LIMIT_MAX, null]) {
        expect(await codeOf(owner, sql, [user.id, value])).toBe('ok')
      }
    }
  })
})

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'db-limits.ts')

interface Run {
  readonly code: number
  readonly text: string
}

/** The script itself, on the scratch database, with the settings of the tests. */
function runScript(args: readonly string[], over: Record<string, string> = {}): Promise<Run> {
  const { host, port, user, password } = db.ownerConfig
  const env = {
    ...process.env,
    POSTGRES_HOST: host,
    POSTGRES_PORT: String(port),
    POSTGRES_USER: user,
    POSTGRES_PASSWORD: password,
    POSTGRES_DB: db.name,
    ...over,
  }
  return new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, ...args], { env }, (error, stdout, stderr) => {
      resolve({ code: error === null ? 0 : 1, text: stdout + stderr })
    })
  })
}

describe('pnpm db:limits', () => {
  const emailOf = async (user: User): Promise<string> =>
    (await one<string>('select email as value from app_user where id = $1', [user.id])) ?? ''

  it('says what it will write, writes both caps, and puts them back', async () => {
    const [user, other] = [await newUserWithSession(app), await newUserWithSession(app)]
    const email = await emailOf(user)
    const set = ['--email', ` ${email.toUpperCase()} `, '--accounts', '50', '--projects', '200']
    const first = await runScript(set)
    expect(first).toMatchObject({ code: 0 })
    expect(first.text).toMatch(/olağan \(ordinary\) -> 50\n.*olağan \(ordinary\) -> 200\nYazıldı/)
    expect(first.text).toContain(`${db.name}: ${email}`)
    expect(await capsOf(user)).toEqual([50, 200])
    expect(await capsOf(other)).toEqual([null, null])

    const back = await runScript(['--email', email, '--default'])
    expect(back.text).toMatch(/50 -> olağan \(ordinary\)\n.*200 -> olağan \(ordinary\)\nYazıldı/)
    expect(await capsOf(user)).toEqual([null, null])
  })

  it('fails for an unknown person and writes nothing', async () => {
    const set = (): Promise<unknown> =>
      one('select count(*)::int as value from app_user where account_cap = 77', [])
    const args = ['--email', 'yok@example.test', '--accounts', '77', '--projects', '77']
    const run = await runScript(args)
    expect(run.code).toBe(1)
    expect(run.text).toMatch(/kayıtlı kişi yok/)
    expect(run.text).not.toMatch(/Yazıldı|about to write/)
    expect(await set()).toBe(0)
  })

  it('shows neither a password nor where the database is when it cannot connect', async () => {
    const args = ['--email', 'biri@example.test', '--default']
    const wrong = 'made-up-wrong-password'
    for (const over of [{ POSTGRES_PASSWORD: wrong }, { POSTGRES_PORT: '1' }]) {
      const run = await runScript(args, over)
      expect(run.code).toBe(1)
      expect(run.text).toMatch(/tamamlanamadı/)
      for (const secret of [wrong, db.ownerConfig.password, db.ownerConfig.host, ':1']) {
        expect(run.text.includes(secret)).toBe(false)
      }
    }
  })

  it.each<[string, readonly string[]]>([
    ['no e-mail', ['--default']],
    ['an empty e-mail', ['--email', ' ', '--default']],
    ['no caps', ['--email', 'a@example.test']],
    ['one cap only', ['--email', 'a@example.test', '--accounts', '5']],
    ['both a number and --default', ['--email', 'a@example.test', '--default', '--accounts', '5']],
    ['zero', ['--email', 'a@example.test', '--accounts', '0', '--projects', '5']],
    ['over the most', ['--email', 'a@example.test', '--accounts', '5', '--projects', '1001']],
    ['not a whole number', ['--email', 'a@example.test', '--accounts', '5.5', '--projects', '5']],
    ['an unknown option', ['--email', 'a@example.test', '--default', '--hepsi']],
    ['two e-mails', ['--email', 'a@example.test', '--email', 'b@example.test', '--default']],
    ['an option without its value', ['--email', 'a@example.test', '--default', '--database']],
  ])('refuses %s before it connects', (_what, args) => {
    expect(() => parseLimitsArgs(args)).toThrow(LimitsError)
  })
})
