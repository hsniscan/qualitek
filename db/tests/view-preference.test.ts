// 0029: how a person has arranged a table on their own screen (decision 0021 §2). The project does not
// keep the people in it apart, so what is asked here is mostly what one member gets of another.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addProjectMember,
  extraSession,
  newUserWithSession,
  projectDelete,
  projectRestore,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT } from './helpers/auth.ts'
import { addSecondOwner, backendPid, untilWaiting } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { installedFirm, memberOf } from './helpers/people.ts'
import { sibling } from './helpers/people-members.ts'
import { VIEW, preferenceRead, preferenceWrite } from './helpers/view-preference.ts'
import { createScratchDatabase, inSession, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let at: Firm
let one: User
let two: User

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  at = await installedFirm(app)
  one = await memberOf(app, owner, at, { roles: ['viewer'] })
  two = await memberOf(app, owner, at, { roles: ['viewer'] })
})

afterAll(() => teardown([app, owner], db))

const hidden = (...paths: readonly string[]): string => JSON.stringify({ hidden: paths })
const rowsOf = async (projectId: string): Promise<readonly Readonly<Record<string, unknown>>[]> =>
  (
    await owner.query<Record<string, unknown>>(
      `select user_id, account_id, view_id, data from view_preference
        where project_id = $1 order by user_id, view_id`,
      [projectId],
    )
  ).rows

describe('the arrangement of one person', () => {
  it('is theirs alone, in one project and one view, from every session of theirs', async () => {
    const { projectId } = at
    expect(await preferenceRead(app, one.token, projectId)).toEqual({})
    expect(await preferenceWrite(app, one.token, projectId, hidden('a'))).toBe('saved')
    expect(await preferenceRead(app, one.token, projectId)).toEqual({ hidden: ['a'] })
    const token = await extraSession(owner, one.id)
    expect(await preferenceRead(app, token, projectId)).toEqual({ hidden: ['a'] })

    expect(await preferenceRead(app, two.token, projectId)).toEqual({})
    expect(await preferenceRead(app, at.boss.token, projectId)).toEqual({})
    expect(await preferenceRead(app, one.token, projectId, 'other_table')).toEqual({})
    const besides = await sibling(app, at)
    await addProjectMember(owner, besides.projectId, one.id, ['viewer'])
    expect(await preferenceRead(app, one.token, besides.projectId)).toEqual({})

    // What another writes changes nothing of it, though it is the same project and the same view.
    expect(await preferenceWrite(app, two.token, projectId, hidden('b'))).toBe('saved')
    expect(await preferenceRead(app, one.token, projectId)).toEqual({ hidden: ['a'] })
    expect(await preferenceRead(app, two.token, projectId)).toEqual({ hidden: ['b'] })
  })

  it('is not told by the settings of the scope, whoever they name', async () => {
    await inSession(app, { accountId: at.accountId, projectId: at.projectId }, async () => {
      await app.query(`select set_config('app.user_id', $1, true)`, [one.id])
      expect(await preferenceRead(app, two.token, at.projectId)).toEqual({ hidden: ['b'] })
    })
  })

  it('is written whole over the one before, and emptied without a row being deleted', async () => {
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    const own = async (): Promise<unknown> =>
      (await rowsOf(at.projectId)).filter(({ user_id: id }) => id === person.id)
    const row = { user_id: person.id, account_id: at.accountId, view_id: VIEW }
    await preferenceWrite(app, person.token, at.projectId, '{"dense": true}')
    await preferenceWrite(app, person.token, at.projectId, hidden('a'))
    expect(await own()).toEqual([{ ...row, data: { hidden: ['a'] } }])
    await preferenceWrite(app, person.token, at.projectId, '{}')
    expect(await own()).toEqual([{ ...row, data: {} }])
  })

  it('writes no operation, and an owner who is in no project has one too', async () => {
    const operations = async (): Promise<unknown> =>
      (await owner.query('select count(*) as n from operation')).rows
    const before = await operations()
    const second = await addSecondOwner(app, owner, at.accountId)
    expect(await preferenceWrite(app, second.token, at.projectId, hidden('c'))).toBe('saved')
    expect(await preferenceRead(app, second.token, at.projectId)).toEqual({ hidden: ['c'] })
    expect(await operations()).toEqual(before)
  })

  it('can be saved in an archived project', async () => {
    const other = await installedFirm(app)
    await setProjectStatus(owner, other.projectId, 'archived')
    expect(await preferenceWrite(app, other.boss.token, other.projectId)).toBe('saved')
    expect(await preferenceRead(app, other.boss.token, other.projectId)).toEqual({ dense: true })
  })
})

describe('whoever may not enter the project', () => {
  it('reads nothing and leaves no row, whatever keeps them out', async () => {
    const place = await installedFirm(app)
    const { projectId, accountId, boss } = place
    const person = await memberOf(app, owner, place, { roles: ['viewer'] })
    await preferenceWrite(app, person.token, projectId, hidden('a'))
    const stored = await rowsOf(projectId)
    expect(stored).toHaveLength(1)
    const isOut = async (token: Buffer, id = projectId): Promise<void> => {
      expect(await preferenceRead(app, token, id)).toBeNull()
      expect(await preferenceWrite(app, token, id, hidden('z'))).toBe('not_found')
      expect(await rowsOf(projectId)).toEqual(stored)
    }

    await isOut((await newUserWithSession(app)).token)
    await isOut(Buffer.alloc(32, 7))
    await isOut(person.token, randomUUID())
    await setProjectMemberActive(owner, projectId, person.id, false)
    await isOut(person.token)
    await setProjectMemberActive(owner, projectId, person.id, true)
    await setAccountStatus(owner, accountId, 'suspended')
    await isOut(person.token)
    await setAccountStatus(owner, accountId, 'active')
    expect((await projectDelete(app, boss.token, accountId, projectId)).outcome).toBe('deleted')
    await isOut(person.token)
    // It was kept, for the day they come back.
    expect((await projectRestore(app, boss.token, accountId, projectId)).outcome).toBe('restored')
    expect(await preferenceRead(app, person.token, projectId)).toEqual({ hidden: ['a'] })
  })
})

describe('two at the same time', () => {
  it('of one person: the second waits and wins, and there is one row', async () => {
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    await withClient(db.app, async (first) => {
      await withClient(db.app, async (second) => {
        const pid = await backendPid(second)
        await first.query('begin')
        await preferenceWrite(first, person.token, at.projectId, hidden('first'))
        const waiting = preferenceWrite(second, person.token, at.projectId, hidden('second'))
        await untilWaiting(owner, pid)
        await first.query('commit')
        expect(await waiting).toBe('saved')
      })
    })
    expect(await preferenceRead(app, person.token, at.projectId)).toEqual({ hidden: ['second'] })
    const rows = await rowsOf(at.projectId)
    expect(rows.filter(({ user_id: id }) => id === person.id)).toHaveLength(1)
  })

  it('beside another person and beside a change of the project: nobody waits', async () => {
    const [left, right] = [
      await memberOf(app, owner, at, { roles: ['viewer'] }),
      await memberOf(app, owner, at, { roles: ['viewer'] }),
    ]
    await withClient(db.app, async (other) => {
      await owner.query('begin')
      await other.query('begin')
      try {
        // As every path that changes the project holds it (decision 0018 §1).
        await owner.query('select pg_advisory_xact_lock(app_project_lock_key($1))', [at.projectId])
        await owner.query('select 1 from project where id = $1 for no key update', [at.projectId])
        await app.query(`set lock_timeout = '500ms'`)
        expect(await preferenceWrite(other, left.token, at.projectId)).toBe('saved')
        expect(await preferenceWrite(app, right.token, at.projectId)).toBe('saved')
      } finally {
        await app.query('reset lock_timeout')
        await other.query('rollback')
        await owner.query('rollback')
      }
    })
  })
})

describe('what is no arrangement', () => {
  it('is refused with the name of the argument', async () => {
    const { token } = one
    const { projectId } = at
    const long = JSON.stringify({ hidden: ['x'.repeat(32_768)] })
    const cases: readonly (readonly [() => Promise<unknown>, string])[] = [
      [() => preferenceRead(app, token, null), 'p_project_id'],
      [() => preferenceRead(app, token, projectId, null), 'p_view_id'],
      [() => preferenceWrite(app, token, null), 'p_project_id'],
      [() => preferenceWrite(app, token, projectId, '{}', null), 'p_view_id'],
      [() => preferenceWrite(app, token, projectId, '{}', 'Not an id'), 'p_view_id'],
      [() => preferenceWrite(app, token, projectId, '{}', `a${'b'.repeat(64)}`), 'p_view_id'],
      [() => preferenceWrite(app, token, projectId, null), 'p_data'],
      [() => preferenceWrite(app, token, projectId, '[]'), 'p_data'],
      [() => preferenceWrite(app, token, projectId, 'null'), 'p_data'],
      [() => preferenceWrite(app, token, projectId, long), 'p_data'],
    ]
    for (const [call, argument] of cases) {
      await expect(call(), argument).rejects.toMatchObject({
        code: INVALID_ARGUMENT,
        message: `app: invalid argument ${argument}`,
      })
    }
  })

  it('holds what the server lets through: 16 KiB of names as they are sent', async () => {
    const names = Array.from({ length: 3_000 }, () => 'a')
    const sent = JSON.stringify({ hidden: names })
    expect(Buffer.byteLength(sent)).toBeGreaterThan(12_000)
    expect(await preferenceWrite(app, one.token, at.projectId, sent, 'long_table')).toBe('saved')
  })
})
