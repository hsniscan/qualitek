// What 0015_people_members.sql promises whatever the flow (decision 0013 §9): invalid arguments, the
// isolation level, lists in a READ ONLY transaction, one account's people out of another's reach,
// and that temporary objects of the caller change no result. The routines themselves are checked in
// people-catalog.test.ts.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  addProjectMember,
  newUserWithSession,
} from './helpers/accounts.ts'
import { INVALID_ARGUMENT, key32 } from './helpers/auth.ts'
import { addSecondOwner, ownerAdd } from './helpers/membership.ts'
import { installedFirm, invite, memberOf, newParty } from './helpers/people.ts'
import {
  accountPeople,
  memberDeactivate,
  memberId,
  memberSet,
  personRemove,
  projectJoin,
  projectMembers,
  refused,
  removed,
  snapshot,
} from './helpers/people-members.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

describe('arguments and isolation level', () => {
  it('QK010 names the argument, never its value', async () => {
    const { boss, projectId, accountId } = await installedFirm(app)
    const { token } = boss
    const id = await memberId(owner, projectId, boss)
    const roles = ['viewer']
    type Token = Buffer | null
    type Id = string | null
    const inProject: [string, (t: Token, p: Id) => Promise<unknown>][] = [
      ['members', (t, p) => projectMembers(app, t, p)],
      ['set', (t, p) => memberSet(app, t, p, id, roles)],
      ['deactivate', (t, p) => memberDeactivate(app, t, p, id)],
      ['join', (t, p) => projectJoin(app, t, p, roles)],
    ]
    const inAccount: [string, (t: Token, a: Id) => Promise<unknown>][] = [
      ['people', (t, a) => accountPeople(app, t, a)],
      ['remove', (t, a) => personRemove(app, t, a, boss.id)],
    ]
    const cases: [string, () => Promise<unknown>, string][] = [
      ...inProject.flatMap(([name, call]): [string, () => Promise<unknown>, string][] => [
        [name, () => call(null, projectId), 'p_token_hash'],
        [name, () => call(Buffer.from('kisa'), projectId), 'p_token_hash'],
        [name, () => call(token, null), 'p_project_id'],
      ]),
      ...inAccount.flatMap(([name, call]): [string, () => Promise<unknown>, string][] => [
        [name, () => call(null, accountId), 'p_token_hash'],
        [name, () => call(Buffer.from('kisa'), accountId), 'p_token_hash'],
        [name, () => call(token, null), 'p_account_id'],
      ]),
      ['set', () => memberSet(app, token, projectId, null, roles), 'p_member_id'],
      ['set', () => memberSet(app, token, projectId, id, roles, null, null), 'p_expect_active'],
      ['deactivate', () => memberDeactivate(app, token, projectId, null), 'p_member_id'],
      ['remove', () => personRemove(app, token, accountId, null), 'p_user_id'],
    ]
    for (const [name, call, argument] of cases) {
      const error = (await call().then(
        () => ({ code: 'ok', message: '' }),
        (e: unknown) => e,
      )) as { code: string; message: string }
      expect(error.code, `${name} ${argument}`).toBe(INVALID_ARGUMENT)
      expect(error.message).toMatch(new RegExp(`^(app|auth): invalid argument ${argument}$`))
    }
  })

  it('the writers: QK012 outside READ COMMITTED; the lists work in a READ ONLY one', async () => {
    const at = await installedFirm(app)
    const { boss, projectId, accountId } = at
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    const id = await memberId(owner, projectId, person)
    const second = await addSecondOwner(app, owner, accountId)
    const before = await snapshot(owner, accountId)
    await withClient(db.app, async (client) => {
      for (const level of ['repeatable read', 'serializable']) {
        for (const call of [
          () => memberSet(client, boss.token, projectId, id, ['editor']),
          () => memberDeactivate(client, boss.token, projectId, id),
          () => projectJoin(client, second.token, projectId, ['viewer']),
          () => personRemove(client, boss.token, accountId, person.id),
        ]) {
          await client.query(`begin isolation level ${level}`)
          const error = (await call().catch((e: unknown) => e)) as { code: string }
          expect(error.code, level).toBe(READ_COMMITTED_REQUIRED)
          await client.query('rollback')
        }
      }
      for (const mode of ['read only', 'isolation level serializable read only']) {
        await client.query(`begin ${mode}`)
        expect(await projectMembers(client, boss.token, projectId)).toHaveLength(2)
        expect(await accountPeople(client, boss.token, accountId)).toHaveLength(3)
        await client.query('commit')
      }
    })
    expect(await snapshot(owner, accountId)).toEqual(before)
  })

  it('an invalid session: no rows, not_authenticated', async () => {
    const { boss, projectId, accountId } = await installedFirm(app)
    const token = key32()
    const id = await memberId(owner, projectId, boss)
    expect(await projectMembers(app, token, projectId)).toEqual([])
    expect(await accountPeople(app, token, accountId)).toEqual([])
    expect([
      await memberSet(app, token, projectId, id, ['viewer']),
      await memberDeactivate(app, token, projectId, id),
      await projectJoin(app, token, projectId, ['viewer']),
    ]).toEqual(['not_authenticated', 'not_authenticated', 'not_authenticated'])
    expect(await personRemove(app, token, accountId, boss.id)).toEqual(refused('not_authenticated'))
  })
})

it("an owner of one account finds, changes and removes nobody of another's", async () => {
  const [at, other] = [await installedFirm(app), await installedFirm(app)]
  const person = await memberOf(app, owner, other, { roles: ['viewer'] })
  const id = await memberId(owner, other.projectId, person)
  const partyId = await newParty(app, other, 'client')
  const before = await snapshot(owner, other.accountId)
  const { token } = at.boss
  expect(await projectMembers(app, token, other.projectId)).toEqual([])
  expect(await accountPeople(app, token, other.accountId)).toEqual([])
  for (const projectId of [other.projectId, at.projectId]) {
    expect(await memberSet(app, token, projectId, id, ['viewer'], partyId)).toBe('not_found')
    expect(await memberDeactivate(app, token, projectId, id)).toBe('not_found')
  }
  expect(await projectJoin(app, token, other.projectId, ['viewer'], partyId)).toBe('not_found')
  expect(await personRemove(app, token, other.accountId, person.id)).toEqual(refused('not_found'))
  expect(await personRemove(app, token, at.accountId, person.id)).toEqual(
    refused('person_not_found'),
  )
  expect(await snapshot(owner, other.accountId)).toEqual(before)
})

describe("the caller's temporary tables and types", () => {
  it('change no result', async () => {
    const at = await installedFirm(app)
    const { boss, projectId, accountId } = at
    const partyId = await newParty(app, at, 'client')
    const person = await memberOf(app, owner, at, { roles: ['viewer'], partyId })
    const id = await memberId(owner, projectId, person)
    await invite(owner, at, { email: 'x@example.test', partyId, by: person.id })
    const second = await addSecondOwner(app, owner, accountId)
    const stranger = await newUserWithSession(app)
    await addProjectMember(owner, projectId, stranger.id, ['viewer'])
    await withClient(db.app, async (hijacker) => {
      // Planted: empty copies of every table the functions read, and an account the stranger owns.
      for (const table of [
        'account',
        'project',
        'project_member',
        'party',
        'invitation',
        'operation',
        'definition_version',
        'account_member_event',
        'app_user',
        'app_session',
      ]) {
        await hijacker.query(`create temp table ${table} (id uuid, user_id uuid, project_id uuid)`)
      }
      await hijacker.query(
        `create temp table account_member as
           select '${accountId}'::uuid as account_id, '${stranger.id}'::uuid as user_id,
                  'owner'::text as account_role, true as active`,
      )
      for (const name of ['places', 'members', 'people', 'invitations', 'record']) {
        await hijacker.query(`create temp table ${name} (x int)`)
      }
      const types = ['text', 'uuid', 'bytea', 'bool', 'int4', 'int8', 'jsonb', 'timestamptz']
      for (const type of types) await hijacker.query(`create temp table ${type} (x int)`)

      expect(await projectMembers(hijacker, boss.token, projectId)).toEqual(
        await projectMembers(app, boss.token, projectId),
      )
      expect(await accountPeople(hijacker, boss.token, accountId)).toEqual(
        await accountPeople(app, boss.token, accountId),
      )
      expect(await accountPeople(hijacker, stranger.token, accountId)).toEqual([])
      expect(await personRemove(hijacker, stranger.token, accountId, person.id)).toEqual(
        refused('not_found'),
      )
      expect(await projectJoin(hijacker, second.token, projectId, ['viewer'])).toBe('joined')
      const set = await memberSet(hijacker, boss.token, projectId, id, ['client_qc'], partyId)
      expect(set).toBe('updated')
      expect(await memberDeactivate(hijacker, boss.token, projectId, id)).toBe('deactivated')
      expect(await personRemove(hijacker, boss.token, accountId, second.id)).toEqual(removed(1, 0))
      expect((await ownerAdd(hijacker, boss.token, accountId, stranger.id)).outcome).toBe('added')
    })
  })
})
