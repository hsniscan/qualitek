// The runner refuses roles that are entangled with others (M1): a role that inherits the login
// role, privileges or policies naming the login role itself, role-level settings, and a group role
// that is not exactly the NOLOGIN, powerless role the runner set up. Every refusal leaves both
// roles exactly as they were. Each test uses its own throwaway login and group roles; afterAll
// drops them all.
import { randomBytes } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { APP_ACCESS_ROLE } from '../src/app-role.ts'
import { ConfigError } from '../src/config.ts'
import { roleTracker, snapshotRole } from './helpers/roles.ts'
import { ensureAppRoles } from './helpers/shared-roles.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
const roles = roleTracker()

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
})

afterAll(async () => {
  const client = owner as pg.Client | undefined
  if (client !== undefined) await roles.dropAll(client)
  await teardown([owner], db)
})

const PASSWORD = `tmp-${randomBytes(8).toString('hex')}`

interface Pair {
  readonly login: string
  readonly group: string
}

/** A login role and a group role set up exactly as the runner leaves them. */
async function cleanPair(): Promise<Pair> {
  const pair = { login: roles.name(), group: roles.name('qualitek_tmp_grp') }
  await ensureAppRoles(owner, { user: pair.login, password: PASSWORD }, pair.group)
  return pair
}

/** Runs the setup again and expects a refusal that names `pattern` and changes nothing. */
async function expectRefusal(pair: Pair, pattern: RegExp, user = pair.login): Promise<string> {
  const before = [await snapshotRole(owner, user), await snapshotRole(owner, pair.group)]
  const error = await ensureAppRoles(owner, { user, password: PASSWORD }, pair.group).catch(
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ConfigError)
  const message = (error as Error).message
  expect(message).toMatch(pattern)
  expect(message).not.toContain(PASSWORD)
  expect(message).toMatch(/\//) // bilingual: Turkish / English
  const after = [await snapshotRole(owner, user), await snapshotRole(owner, pair.group)]
  expect(after).toEqual(before)
  return message
}

describe('the login role (M1)', () => {
  it('a correctly set up pair is accepted again on a second and third run', async () => {
    const pair = await cleanPair()
    await ensureAppRoles(owner, { user: pair.login, password: PASSWORD }, pair.group)
    await ensureAppRoles(owner, { user: pair.login, password: PASSWORD }, pair.group)
  })

  it('the real application role and group, with every grant the migrations made, are accepted', async () => {
    await ensureAppRoles(owner, db.settings.app)
    const grants = await owner.query<{ n: number }>(
      `select count(*)::int as n from pg_shdepend
        where refclassid = 'pg_authid'::regclass and deptype = 'a'
          and refobjid = (select oid from pg_roles where rolname = $1)`,
      [APP_ACCESS_ROLE],
    )
    expect(grants.rows[0]?.n).toBeGreaterThan(0)
  })

  it('refuses when another role is a member of the login role (it would inherit everything)', async () => {
    const pair = await cleanPair()
    const inheritor = roles.name()
    await owner.query(`create role ${inheritor} LOGIN; grant ${pair.login} to ${inheritor}`)
    const message = await expectRefusal(pair, /has members/)
    expect(message).toContain(inheritor)
  })

  it('refuses when the login role holds a privilege of its own (ACL entry)', async () => {
    const pair = await cleanPair()
    await owner.query(`grant select on app_user to ${pair.login}`)
    await expectRefusal(pair, /privileges of its own/)
  })

  it('refuses when the login role holds a column privilege or a database privilege', async () => {
    const pair = await cleanPair()
    await owner.query(`grant select (email) on app_user to ${pair.login}`)
    await expectRefusal(pair, /privileges of its own/)
    const other = await cleanPair()
    await owner.query(`grant create on database ${db.name} to ${other.login}`)
    await expectRefusal(other, /privileges of its own/)
  })

  it('refuses when a row level security policy names the login role', async () => {
    const pair = await cleanPair()
    await owner.query(`create policy guard_probe on record to ${pair.login} using (true)`)
    try {
      const message = await expectRefusal(pair, /policies/)
      // L3: the message says why such a policy is never written and that the check spans databases.
      expect(message).toMatch(/never written TO a specific role/)
      expect(message).toMatch(/every database/)
      expect(message).toMatch(/TO <rol>/)
    } finally {
      await owner.query('drop policy guard_probe on record')
    }
  })

  it('refuses when the login role has a role-level setting, in any database or all of them', async () => {
    const pair = await cleanPair()
    await owner.query(`alter role ${pair.login} set app.account_id = '${randomUUIDText()}'`)
    await expectRefusal(pair, /role settings/)
    const other = await cleanPair()
    await owner.query(
      `alter role ${other.login} in database ${db.name} set app.project_id = '${randomUUIDText()}'`,
    )
    await expectRefusal(other, /role settings/)
  })

  it('refuses when the login role holds its group membership WITH ADMIN OPTION', async () => {
    const pair = await cleanPair()
    await owner.query(`grant ${pair.group} to ${pair.login} with admin option`)
    await expectRefusal(pair, /ADMIN OPTION/)
  })
})

describe('the group role (M1)', () => {
  it('refuses a group that is a member of another role (e.g. pg_read_all_data)', async () => {
    const pair = await cleanPair()
    await owner.query(`grant pg_read_all_data to ${pair.group}`)
    const message = await expectRefusal(pair, /is a member of pg_read_all_data/)
    expect(message).toContain(pair.group)
  })

  it.each(['LOGIN', 'SUPERUSER', 'BYPASSRLS', 'CREATEDB', 'CREATEROLE', 'REPLICATION'])(
    'refuses a group with %s',
    async (attribute) => {
      const pair = await cleanPair()
      await owner.query(`alter role ${pair.group} ${attribute}`)
      await expectRefusal(pair, new RegExp(`has ${attribute}`))
    },
  )

  it('refuses a group that owns an object', async () => {
    const pair = await cleanPair()
    await owner.query(
      `create table guard_owned (id int); alter table guard_owned owner to ${pair.group}`,
    )
    try {
      await expectRefusal(pair, /owns objects/)
    } finally {
      await owner.query('drop table guard_owned')
    }
  })

  it('refuses a group with a role-level setting', async () => {
    const pair = await cleanPair()
    await owner.query(`alter role ${pair.group} set app.account_id = '${randomUUIDText()}'`)
    await expectRefusal(pair, /role settings/)
  })

  it('refuses a group named in a row level security policy', async () => {
    const pair = await cleanPair()
    await owner.query(`create policy guard_probe on record to ${pair.group} using (true)`)
    try {
      const message = await expectRefusal(pair, /policies/)
      expect(message).toMatch(/never written TO a specific role/)
    } finally {
      await owner.query('drop policy guard_probe on record')
    }
  })

  it('refuses a group with a member other than the configured login role', async () => {
    const pair = await cleanPair()
    const stranger = roles.name()
    await owner.query(`create role ${stranger} LOGIN; grant ${pair.group} to ${stranger}`)
    const message = await expectRefusal(pair, /other members/)
    expect(message).toContain(stranger)
  })

  it('APP_DB_USER renamed while the old login role is still a member: refuses, revokes nothing', async () => {
    const pair = await cleanPair()
    const renamed = roles.name()
    const message = await expectRefusal(pair, /other members/, renamed)
    expect(message).toContain(pair.login)
    expect(message).toMatch(/drop role|revoke/)
    const created = await owner.query('select 1 from pg_roles where rolname = $1', [renamed])
    expect(created.rowCount).toBe(0)
    // After the operator detaches the old role, the new name is set up.
    await owner.query(`revoke ${pair.group} from ${pair.login}`)
    await ensureAppRoles(owner, { user: renamed, password: PASSWORD }, pair.group)
  })

  it("accepts the runner's own membership that PostgreSQL adds for a CREATEROLE creator", async () => {
    // A non-superuser CREATEROLE owner is granted ADMIN on the roles it creates, without INHERIT
    // and without SET: it can manage the membership but never use the role's privileges.
    const pair = await cleanPair()
    const me = owner.escapeIdentifier(db.settings.owner.user)
    await owner.query(
      `grant ${pair.group} to ${me} with admin option, inherit false, set false;
       grant ${pair.login} to ${me} with admin option, inherit false, set false`,
    )
    try {
      await ensureAppRoles(owner, { user: pair.login, password: PASSWORD }, pair.group)
      await owner.query(`revoke ${pair.login} from ${me}`)
      await owner.query(`grant ${pair.login} to ${me} with inherit true`)
      await expectRefusal(pair, /has members/)
    } finally {
      // CASCADE: the runner's later grants were recorded with this membership as grantor.
      await owner.query(
        `revoke ${pair.group} from ${me} cascade; revoke ${pair.login} from ${me} cascade`,
      )
    }
  })
})

function randomUUIDText(): string {
  return '00000000-0000-4000-8000-' + randomBytes(6).toString('hex')
}
