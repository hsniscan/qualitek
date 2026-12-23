// app_project_person_names (0026, decision 0019 §7): the names of the people of the project the scope
// is in, whoever asks. It trusts the two settings of the scope, so what it gives without one, with a
// wrong one and about people of other projects is asked here.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addProjectMember, newUserWithSession } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT } from './helpers/auth.ts'
import { addSecondOwner, ownerRemove } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { sibling } from './helpers/people-members.ts'
import { installedFirm, memberOf } from './helpers/people.ts'
import { NO_SCOPE, enterScope, personNames } from './helpers/records.ts'
import { createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase, Session } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let at: Firm
/** Another project of the same account, and one of another account. */
let besides: Firm
let elsewhere: Firm
const people: Record<string, User> = {}

const nameOf = async (id: string): Promise<string> => {
  const sql = 'select display_name as name from app_user where id = $1'
  return (await owner.query<{ name: string }>(sql, [id])).rows[0]?.name ?? ''
}

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  at = await installedFirm(app)
  besides = await sibling(app, at)
  elsewhere = await installedFirm(app)
  people['member'] = await memberOf(app, owner, at, { roles: ['viewer'] })
  people['former'] = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
  people['of both'] = await memberOf(app, owner, at, { roles: ['viewer'] })
  await addProjectMember(owner, besides.projectId, people['of both'].id, ['viewer'])
  people['of the other project'] = await memberOf(app, owner, besides, { roles: ['viewer'] })
  people['of another account'] = await memberOf(app, owner, elsewhere, { roles: ['viewer'] })
  people['owner in no project'] = await addSecondOwner(app, owner, at.accountId)
  const gone = await addSecondOwner(app, owner, at.accountId)
  expect((await ownerRemove(app, at.boss.token, at.accountId, gone.id)).outcome).toBe('removed')
  people['former owner'] = gone
  people['nobody'] = await newUserWithSession(app)
  for (const [i, user] of Object.values(people).entries())
    await owner.query('update app_user set display_name = $2 where id = $1', [
      user.id,
      `Kişi ${String(i)}`,
    ])
})

afterAll(() => teardown([app, owner], db))

const scopeOf = ({ accountId, projectId }: Firm): Session => ({ accountId, projectId })
const ids = (): string[] => Object.values(people).map(({ id }) => id)

/** Whose names come, by what they are called above. */
async function named(place: Firm, asked: readonly string[] = ids()): Promise<readonly string[]> {
  const rows = await inSession(app, scopeOf(place), () => personNames(app, asked))
  for (const { user_id, display_name } of rows) expect(display_name).toBe(await nameOf(user_id))
  return Object.keys(people).filter((who) =>
    rows.some(({ user_id }) => user_id === people[who]?.id),
  )
}

const errorOf = async (session: Session, asked: readonly string[] | null): Promise<unknown> =>
  inSession(app, session, () =>
    personNames(app, asked).then(
      () => 'answered',
      (error: unknown) => (error as { code?: unknown }).code,
    ),
  )

describe('whose names come', () => {
  it('those who are or were in the project or in its account, and nobody else', async () => {
    expect(await named(at)).toEqual([
      ...['member', 'former', 'of both', 'owner in no project', 'former owner'],
    ])
    expect(await named(besides)).toEqual([
      ...['of both', 'of the other project', 'owner in no project', 'former owner'],
    ])
    expect(await named(elsewhere)).toEqual(['of another account'])
  })

  it('an unknown id has no name, and one asked twice comes once', async () => {
    const { id } = people['member'] ?? { id: '' }
    expect(await named(at, [randomUUID(), id, id])).toEqual(['member'])
    await inSession(app, scopeOf(at), async () => {
      expect(await personNames(app, [id, id])).toHaveLength(1)
      expect(await personNames(app, [randomUUID()])).toEqual([])
      expect(await personNames(app, [])).toEqual([])
    })
  })

  it('a name and an id: no address, no secret', async () => {
    const { id } = people['member'] ?? { id: '' }
    const rows = await inSession(app, scopeOf(at), () => personNames(app, [id]))
    expect(rows.map((row) => Object.keys(row))).toEqual([['user_id', 'display_name']])
    const { rows: declared } = await owner.query<{ result: string }>(
      `select pg_get_function_result(oid) as result from pg_proc where proname = 'app_project_person_names'`,
    )
    expect(declared).toEqual([{ result: 'TABLE(user_id uuid, display_name text)' }])
  })
})

describe('without the scope of a project it answers nothing', () => {
  it.each<[string, () => Session]>([
    ['no setting', () => ({ accountId: null, projectId: null })],
    ['no project', () => ({ accountId: at.accountId, projectId: null })],
    ['no account', () => ({ accountId: null, projectId: at.projectId })],
    ['empty settings', () => ({ accountId: '', projectId: '' })],
    ['the account of others', () => ({ ...scopeOf(at), accountId: elsewhere.accountId })],
    ['the project of others', () => ({ ...scopeOf(at), projectId: elsewhere.projectId })],
    ['a project that is not there', () => ({ ...scopeOf(at), projectId: randomUUID() })],
  ])('%s', async (_what, session) => {
    expect(await errorOf(session(), ids())).toBe(NO_SCOPE)
    // also when nobody is asked for: a forgotten scope is found at once
    expect(await errorOf(session(), [])).toBe(NO_SCOPE)
  })

  it('a setting that is no id is an error', async () => {
    expect(await errorOf({ ...scopeOf(at), projectId: 'x' }, ids())).toBe('22P02')
  })
})

it('up to 1,000 ids', async () => {
  const many = (n: number): string[] => Array.from({ length: n }, () => randomUUID())
  expect(await errorOf(scopeOf(at), many(1000))).toBe('answered')
  expect(await errorOf(scopeOf(at), many(1001))).toBe(INVALID_ARGUMENT)
  expect(await errorOf(scopeOf(at), null)).toBe(INVALID_ARGUMENT)
})

it("the caller's temporary tables and types change nothing", async () => {
  const hijacker = await db.app()
  try {
    const { id } = people['nobody'] ?? { id: '' }
    await hijacker.query(
      `create temp table project as select '${at.projectId}'::uuid as id, '${elsewhere.accountId}'::uuid as account_id;
       create temp table project_member as select '${at.projectId}'::uuid as project_id, '${id}'::uuid as user_id;
       create temp table account_member as select '${at.accountId}'::uuid as account_id, '${id}'::uuid as user_id;
       create temp table app_user as select '${id}'::uuid as id, 'Sahte'::text as display_name`,
    )
    for (const type of ['text', 'uuid', 'int4', 'bool'])
      await hijacker.query(`create temp table ${type} (x int)`)
    await hijacker.query('begin')
    await enterScope(hijacker, at)
    const rows = await personNames(hijacker, ids())
    expect(rows.map(({ user_id }) => user_id)).not.toContain(id)
    expect(rows).toHaveLength(5)
    await hijacker.query('rollback')
    await hijacker.query('begin')
    await enterScope(hijacker, { ...at, accountId: elsewhere.accountId })
    await expect(personNames(hijacker, ids())).rejects.toMatchObject({ code: NO_SCOPE })
    await hijacker.query('rollback')
  } finally {
    await hijacker.end()
  }
})

it('reads only, and works in a READ ONLY transaction', async () => {
  const { rows } = await owner.query(
    `select provolatile as v, prosecdef as definer from pg_proc where proname = 'app_project_person_names'`,
  )
  expect(rows).toEqual([{ v: 's', definer: true }])
  await app.query('begin read only')
  try {
    await enterScope(app, at)
    expect(await personNames(app, ids())).toHaveLength(5)
  } finally {
    await app.query('rollback')
  }
})
