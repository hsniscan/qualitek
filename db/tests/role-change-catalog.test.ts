// What 0020_role_changes.sql promises whatever the flow (decision 0014 §14): the routines in the
// catalog, invalid arguments, the isolation level, that asking writes nothing, that the application
// role still cannot write the current definition itself, and that temporary objects of the caller
// change no result.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { READ_COMMITTED_REQUIRED, newUserWithSession } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf, key32 } from './helpers/auth.ts'
import {
  APP_OBJECT_ALLOWLIST,
  appObjectExposureProblems,
  routineProblems,
} from './helpers/exposure.ts'
import { beginScope } from './helpers/install.ts'
import { ROLES, installedFirm, invite, memberOf, newParty } from './helpers/people.ts'
import { snapshot } from './helpers/people-members.ts'
import {
  ROLE_CHANGE_FUNCTIONS,
  ROLE_CHANGE_HELPERS,
  activate,
  activated,
  currentDefinition,
  definitionLock,
  roleRemoval,
  without,
  writeChange,
} from './helpers/role-change.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let appUser: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  appUser = db.settings.app.user
})

afterAll(() => teardown([app, owner], db))

interface RoutineFacts {
  readonly name: string
  readonly args: string
  readonly result: string
  readonly definer: boolean
  readonly config: string[]
  readonly volatility: string
  readonly app: boolean
  readonly pub: boolean
}

async function routines(
  names: readonly string[],
): Promise<Readonly<Record<string, Omit<RoutineFacts, 'name'>>>> {
  const r = await owner.query<RoutineFacts>(
    `select proname as name, pg_get_function_identity_arguments(oid) as args,
            pg_get_function_result(oid) as result,
            prosecdef as definer, proconfig as config, provolatile as volatility,
            has_function_privilege($2, oid, 'EXECUTE') as app,
            has_function_privilege('public', oid, 'EXECUTE') as pub
       from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])`,
    [names, appUser],
  )
  return Object.fromEntries(r.rows.map(({ name, ...facts }) => [name, facts]))
}

const shared = { config: ['search_path=""'], pub: false }

describe('the routines in the catalog', () => {
  it('the three functions: SECURITY DEFINER, allowlisted, the results the API reads', async () => {
    const own = { ...shared, definer: true, app: true }
    const args = ROLE_CHANGE_FUNCTIONS
    expect(await routines(Object.keys(args))).toEqual({
      app_definition_lock: {
        ...own,
        args: args['app_definition_lock'],
        volatility: 'v',
        result: 'TABLE(outcome text, level text, status text, current_definition_id uuid)',
      },
      // Stable: it can neither write nor lock.
      app_role_removal: {
        ...own,
        args: args['app_role_removal'],
        volatility: 's',
        result:
          'TABLE(outcome text, problem text, blocked_members uuid[], moved integer, ' +
          'cleared integer, revoked integer, members jsonb, invitations uuid[])',
      },
      app_definition_activate: {
        ...own,
        args: args['app_definition_activate'],
        volatility: 'v',
        result: 'TABLE(outcome text, moved integer, cleared integer, revoked integer)',
      },
    })
    for (const [name, a] of Object.entries(args)) {
      expect(APP_OBJECT_ALLOWLIST[`${name}(${a})`], name).toBeTruthy()
      // The person acting and their level come from the session, never from an argument.
      expect(a, name).not.toMatch(/user|actor|level/)
    }
    expect(await appObjectExposureProblems(owner, appUser)).toEqual([])
  })

  it('the helpers: not SECURITY DEFINER, closed to the application and to PUBLIC', async () => {
    const closed = { ...shared, definer: false, app: false }
    expect(await routines(Object.keys(ROLE_CHANGE_HELPERS))).toMatchObject(
      Object.fromEntries(
        Object.entries(ROLE_CHANGE_HELPERS).map(([name, args]) => [name, { ...closed, args }]),
      ),
    )
    expect(await routineProblems(owner, appUser)).toEqual([])
    expect(await codeOf(app, `select app_role_is_admin('{}')`, [])).toBe('42501')
  })

  it('app_project_roles was created anew: its privileges are what they were', async () => {
    expect(await routines(['app_project_roles', 'app_account_people'])).toMatchObject({
      app_project_roles: { ...shared, definer: true, app: true, volatility: 's' },
      app_account_people: { ...shared, definer: true, app: true, volatility: 's' },
    })
  })
})

describe('arguments and isolation level', () => {
  it('QK010 names the argument, never its value', async () => {
    const { boss, projectId } = await installedFirm(app)
    const { token } = boss
    const id = randomUUID()
    const bad = Buffer.from('kisa')
    const cases: readonly [() => Promise<unknown>, string][] = [
      ...[null, bad].flatMap((t): [() => Promise<unknown>, string][] => [
        [() => definitionLock(app, t, projectId), 'p_token_hash'],
        [() => roleRemoval(app, t, projectId, 'viewer'), 'p_token_hash'],
        [() => activate(app, t, projectId, id), 'p_token_hash'],
      ]),
      [() => definitionLock(app, token, null), 'p_project_id'],
      [() => roleRemoval(app, token, null, 'viewer'), 'p_project_id'],
      [() => activate(app, token, null, id), 'p_project_id'],
      [() => roleRemoval(app, token, projectId, null), 'p_role_key'],
      [() => activate(app, token, projectId, null), 'p_patch_id'],
    ]
    for (const [call, argument] of cases) {
      const error = (await call().then(
        () => ({ code: 'ok', message: '' }),
        (e: unknown) => e,
      )) as { code: string; message: string }
      expect(error.code, argument).toBe(INVALID_ARGUMENT)
      expect(error.message).toMatch(new RegExp(`^(app|auth): invalid argument ${argument}$`))
    }
  })

  it('the two that lock: QK012 outside READ COMMITTED, whoever asks', async () => {
    const { boss, projectId } = await installedFirm(app)
    const stranger = await newUserWithSession(app)
    await withClient(db.app, async (client) => {
      for (const level of ['repeatable read', 'serializable']) {
        for (const { token } of [boss, stranger]) {
          for (const call of [
            () => definitionLock(client, token, projectId),
            () => activate(client, token, projectId, randomUUID()),
          ]) {
            await client.query(`begin isolation level ${level}`)
            const error = (await call().catch((e: unknown) => e)) as { code: string }
            expect(error.code, level).toBe(READ_COMMITTED_REQUIRED)
            await client.query('rollback')
          }
        }
      }
    })
  })

  it('asking what a removal would do works in a READ ONLY transaction and writes nothing', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    await memberOf(app, owner, at, { roles: ['viewer'], partyId })
    await invite(owner, at, { email: 'x@example.test', partyId })
    const before = await snapshot(owner, at.accountId)
    await withClient(db.app, async (client) => {
      for (const mode of ['read only', 'isolation level serializable read only']) {
        await client.query(`begin ${mode}`)
        const answer = await roleRemoval(client, at.boss.token, at.projectId, 'viewer', 'client_qc')
        expect(answer).toMatchObject({ outcome: 'ok', problem: null, moved: 1, revoked: 1 })
        await client.query('commit')
      }
    })
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it('an invalid session: not_authenticated, and nothing else is told', async () => {
    const { projectId } = await installedFirm(app)
    const token = key32()
    for (const answer of [
      await definitionLock(app, token, projectId),
      await roleRemoval(app, token, projectId, 'viewer'),
      await activate(app, token, projectId, randomUUID()),
    ]) {
      const { outcome, ...rest } = answer
      expect(outcome).toBe('not_authenticated')
      expect(Object.values(rest).filter((value) => value !== null)).toEqual([])
    }
  })
})

describe('the application role itself', () => {
  it('still writes neither the current definition nor a role of a member or an invitation', async () => {
    const at = await installedFirm(app)
    await beginScope(app, at)
    const rows = await writeChange(app, at.boss, at, without(ROLES, 'viewer'))
    await app.query('commit')
    for (const [sql, value] of [
      ['update project set current_definition_id = $2 where id = $1', rows.versionId],
      ['update project_member set role_keys = array[$2::text] where project_id = $1', 'boss'],
      ['update invitation set role_keys = array[$2::text] where project_id = $1', 'boss'],
    ] as const) {
      expect(await codeOf(app, sql, [at.projectId, value]), sql).toBe('42501')
    }
    expect(await currentDefinition(owner, at.projectId)).toBe(rows.baseId)
  })
})

describe("the caller's temporary tables and types", () => {
  it('change no result', async () => {
    const at = await installedFirm(app)
    const { boss, projectId, accountId } = at
    const partyId = await newParty(app, at, 'client')
    await memberOf(app, owner, at, { roles: ['viewer'], partyId })
    await memberOf(app, owner, at, { roles: ['viewer'], partyId, active: false })
    await invite(owner, at, { email: 'x@example.test', partyId })
    const stranger = await newUserWithSession(app)
    const asked = await roleRemoval(app, boss.token, projectId, 'viewer', 'client_qc')
    expect(asked).toMatchObject({ outcome: 'ok', moved: 1, cleared: 1, revoked: 1 })
    await withClient(db.app, async (hijacker) => {
      await beginScope(hijacker, at)
      const { patchId } = await writeChange(hijacker, boss, at, without(ROLES, 'viewer'))
      // Planted: empty copies of every table the functions read, and an account the stranger owns.
      for (const table of [
        'account',
        'project',
        'project_member',
        'party',
        'invitation',
        'operation',
        'definition_version',
        'definition_patch',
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
      for (const name of ['holders', 'known', 'checks', 'judged', 'unclosed', 'record']) {
        await hijacker.query(`create temp table ${name} (x int)`)
      }
      for (const type of ['text', 'uuid', 'bytea', 'bool', 'int4', 'jsonb', 'timestamptz']) {
        await hijacker.query(`create temp table ${type} (x int)`)
      }
      expect((await definitionLock(hijacker, stranger.token, projectId)).outcome).toBe('not_found')
      expect((await roleRemoval(hijacker, stranger.token, projectId, 'viewer')).outcome).toBe(
        'not_found',
      )
      expect((await activate(hijacker, stranger.token, projectId, patchId)).outcome).toBe(
        'not_found',
      )
      expect(await roleRemoval(hijacker, boss.token, projectId, 'viewer', 'client_qc')).toEqual(
        asked,
      )
      expect((await definitionLock(hijacker, boss.token, projectId)).outcome).toBe('locked')
      expect(await activate(hijacker, boss.token, projectId, patchId, 'client_qc')).toEqual(
        activated(1, 1, 1),
      )
      await hijacker.query('rollback')
    })
  })
})
