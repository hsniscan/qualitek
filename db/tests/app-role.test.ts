// The runner's role setup: an existing APP_DB_USER is adopted only when it has no powers beyond
// those the runner gives it, and the password travels as a SCRAM-SHA-256 verifier, never as text.
// Each test uses throwaway login and group roles (the group name is a parameter for this reason):
// the real group already has the real application role as its member, and the runner refuses a
// group with any other member (app-role-entangled.test.ts).
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ensureAppRoles as ensureRealAppRoles, loginRoleStatement } from '../src/app-role.ts'
import type { RoleClient } from '../src/app-role.ts'
import type { AppRoleSettings } from '../src/config.ts'
import { ConfigError } from '../src/config.ts'
import { saslPrep, scramSha256Verifier } from '../src/scram.ts'
import { roleTracker } from './helpers/roles.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
const roles = roleTracker()
const groups = new Map<string, string>()

/** The throwaway group role paired with one throwaway login role. */
function groupFor(login: string): string {
  const group = groups.get(login) ?? roles.name('qualitek_tmp_grp')
  groups.set(login, group)
  return group
}

/** The runner's role setup, with a throwaway group of the login role's own. */
const ensureAppRoles = (client: RoleClient, app: AppRoleSettings): Promise<void> =>
  ensureRealAppRoles(client, app, groupFor(app.user))

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
})

afterAll(async () => {
  // Undefined when beforeAll failed (database unreachable): then there is nothing to clean up.
  const client = owner as pg.Client | undefined
  if (client !== undefined) await roles.dropAll(client)
  await teardown([owner], db)
})

const roleName = (): string => roles.name()

const PASSWORD = `tmp-${randomBytes(8).toString('hex')}`

/** Records every SQL text sent through the client. */
function recording(client: pg.Client): { client: RoleClient; sent: string[] } {
  const sent: string[] = []
  return {
    sent,
    client: {
      query: (text: string, values?: unknown[]) => {
        sent.push(text)
        return client.query(text, values)
      },
      escapeIdentifier: (value: string) => client.escapeIdentifier(value),
      escapeLiteral: (value: string) => client.escapeLiteral(value),
    },
  }
}

async function login(user: string, password: string): Promise<string | undefined> {
  const client = new pg.Client({ ...db.ownerConfig, user, password, connectionTimeoutMillis: 5000 })
  try {
    await client.connect()
    const r = await client.query<{ u: string }>('select current_user as u')
    return r.rows[0]?.u
  } finally {
    await client.end().catch(() => undefined)
  }
}

describe('an existing APP_DB_USER is checked before it is adopted (M2)', () => {
  it.each(['SUPERUSER', 'BYPASSRLS', 'CREATEDB', 'CREATEROLE', 'REPLICATION'])(
    'refuses a role with %s and leaves it unchanged',
    async (attribute) => {
      const name = roleName()
      await owner.query(`create role ${name} LOGIN ${attribute}`)
      const error = await ensureAppRoles(owner, { user: name, password: PASSWORD }).catch(
        (e: unknown) => e,
      )
      expect(error).toBeInstanceOf(ConfigError)
      expect((error as Error).message).toContain(name)
      expect((error as Error).message).toContain(attribute)
      expect((error as Error).message).not.toContain(PASSWORD)
      const member = await owner.query(
        `select 1 from pg_auth_members m join pg_roles r on r.oid = m.member
        where r.rolname = $1`,
        [name],
      )
      expect(member.rowCount).toBe(0)
    },
  )

  it('refuses a role that owns a table, a schema or the database', async () => {
    const tableOwner = roleName()
    const schemaOwner = roleName()
    const databaseOwner = roleName()
    await owner.query(`create role ${tableOwner} LOGIN; create role ${schemaOwner} LOGIN;
                       create role ${databaseOwner} LOGIN`)
    await owner.query(
      `create table tmp_owned (id int); alter table tmp_owned owner to ${tableOwner}`,
    )
    await owner.query(`create schema tmp_schema authorization ${schemaOwner}`)
    await owner.query(`alter database ${db.name} owner to ${databaseOwner}`)
    try {
      for (const name of [tableOwner, schemaOwner, databaseOwner]) {
        await expect(
          ensureAppRoles(owner, { user: name, password: PASSWORD }),
          name,
        ).rejects.toThrow(/owns/)
      }
    } finally {
      await owner.query(
        `alter database ${db.name} owner to ${owner.escapeIdentifier(db.settings.owner.user)}`,
      )
      await owner.query('drop table tmp_owned; drop schema tmp_schema')
    }
  })

  it('refuses a role that is a member of another role', async () => {
    const group = roleName()
    const name = roleName()
    await owner.query(`create role ${group} NOLOGIN; create role ${name} LOGIN in role ${group}`)
    await expect(ensureAppRoles(owner, { user: name, password: PASSWORD })).rejects.toThrow(
      new RegExp(`member of.*${group}`),
    )
  })

  it('a pre-existing role that has expired or allows no connection can log in after the runner (L4)', async () => {
    for (const limits of [`VALID UNTIL '2000-01-01'`, 'CONNECTION LIMIT 0']) {
      const name = roleName()
      await owner.query(`create role ${name} LOGIN ${limits}`)
      await ensureAppRoles(owner, { user: name, password: PASSWORD })
      expect(await login(name, PASSWORD), limits).toBe(name)
      const r = await owner.query<{ limit: number; until: string | null }>(
        `select rolconnlimit as limit, rolvaliduntil::text as until from pg_roles where rolname = $1`,
        [name],
      )
      expect(r.rows, limits).toEqual([{ limit: -1, until: 'infinity' }])
    }
  })

  it('adopts a plain existing role, and re-adopts the role it set up itself', async () => {
    const name = roleName()
    await owner.query(`create role ${name} LOGIN`)
    await ensureAppRoles(owner, { user: name, password: PASSWORD })
    await ensureAppRoles(owner, { user: name, password: PASSWORD })
    const r = await owner.query<{ rolname: string }>(
      `select g.rolname from pg_auth_members m
         join pg_roles g on g.oid = m.roleid join pg_roles u on u.oid = m.member
        where u.rolname = $1`,
      [name],
    )
    expect(r.rows).toEqual([{ rolname: groupFor(name) }])
    expect(await login(name, PASSWORD)).toBe(name)
  })
})

describe('an unusable password is refused before anything is sent (L5)', () => {
  it.each([
    ['empty', ''],
    ['whitespace only', ' \t '],
    ['a control character', 'abc\u0001def'],
    ['a newline', 'abc\ndef'],
    ['DEL', 'abc\u007fdef'],
  ])('%s', async (_label, password) => {
    const name = roleName()
    const { client, sent } = recording(owner)
    const error = await ensureAppRoles(client, { user: name, password }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ConfigError)
    expect((error as Error).message).toMatch(/APP_DB_PASSWORD/)
    if (password.trim() !== '') expect((error as Error).message).not.toContain(password)
    expect(sent).toEqual([])
    const exists = await owner.query('select 1 from pg_roles where rolname = $1', [name])
    expect(exists.rowCount).toBe(0)
  })

  it('a password with spaces inside and non-ASCII letters is accepted', async () => {
    const name = roleName()
    await ensureAppRoles(owner, { user: name, password: ` iç boşluk ${PASSWORD} ` })
    expect(await login(name, ` iç boşluk ${PASSWORD} `)).toBe(name)
  })
})

describe('the password is sent as a SCRAM-SHA-256 verifier (L2)', () => {
  it('builds a verifier of the documented shape with a random salt', () => {
    const first = scramSha256Verifier('secret')
    const second = scramSha256Verifier('secret')
    const shape = /^SCRAM-SHA-256\$4096:[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$/
    expect(first).toMatch(shape)
    expect(second).toMatch(shape)
    expect(first).not.toBe(second)
    const salt = Buffer.alloc(16, 7)
    expect(scramSha256Verifier('secret', salt)).toBe(scramSha256Verifier('secret', salt))
  })

  it('the statement builder carries the verifier, never the password', () => {
    const password = 'O\'Brien\\"x'
    const verifier = scramSha256Verifier(password)
    const sql = loginRoleStatement(owner, 'create', 'some_role', verifier)
    expect(sql).toContain(verifier)
    expect(sql).not.toContain(password)
    expect(sql).toMatch(/^create role "some_role" LOGIN INHERIT .* PASSWORD 'SCRAM-SHA-256\$4096:/)
  })

  it('maps non-ASCII spaces, drops zero-width characters and applies NFKC, like the pg client', () => {
    expect(saslPrep('a\u00a0b\u200dc\uFB01')).toBe('a bcfi')
    expect(saslPrep('plain')).toBe('plain')
  })

  it('a role created this way logs in with the plaintext password; nothing sent holds it', async () => {
    const name = roleName()
    const password = `q'u"o\\te \u00e7\u011f\u00fc\u015f\u0130\u20ac ${randomBytes(4).toString('hex')}`
    const { client, sent } = recording(owner)
    await ensureAppRoles(client, { user: name, password })
    expect(sent.length).toBeGreaterThan(0)
    expect(sent.filter((text) => text.includes(password) || text.includes("q'u"))).toEqual([])
    const stored = await owner.query<{ p: string }>(
      'select rolpassword as p from pg_authid where rolname = $1',
      [name],
    )
    expect(stored.rows[0]?.p).toMatch(/^SCRAM-SHA-256\$4096:/)
    expect(await login(name, password)).toBe(name)
    await expect(login(name, `${password}x`)).rejects.toMatchObject({ code: '28P01' })
  })
})
