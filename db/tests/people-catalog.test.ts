// What 0013_invitation_tables.sql and 0014_people_rights_parties.sql promise whatever the flow
// (decision 0013 §9; the invitation functions in invitations-catalog.test.ts): the routines in the catalog, invalid arguments, the isolation level, and that
// temporary objects of the caller change no result.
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
import {
  PEOPLE_FUNCTIONS,
  PEOPLE_HELPERS,
  installedFirm,
  memberOf,
  membershipOperations,
  newParty,
  partyAdd,
  partyUpdate,
  peopleLevel,
  projectRoles,
} from './helpers/people.ts'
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
  it('the functions: SECURITY DEFINER, allowlisted, the results the API reads', async () => {
    const own = { ...shared, definer: true, app: true }
    const args = PEOPLE_FUNCTIONS
    expect(await routines(Object.keys(args))).toEqual({
      app_project_people_level: {
        ...own,
        args: args['app_project_people_level'],
        volatility: 's',
        result: 'text',
      },
      app_project_roles: {
        ...own,
        args: args['app_project_roles'],
        volatility: 's',
        result:
          'TABLE(role_key text, label jsonb, party_kind text, needs_party boolean, ' +
          'sees_all boolean, restricted boolean, assignable boolean, admin boolean)',
      },
      app_party_add: {
        ...own,
        args: args['app_party_add'],
        volatility: 'v',
        result: 'TABLE(outcome text)',
      },
      app_party_update: {
        ...own,
        args: args['app_party_update'],
        volatility: 'v',
        result: 'TABLE(outcome text)',
      },
      app_project_members: {
        ...own,
        args: args['app_project_members'],
        volatility: 's',
        result:
          'TABLE(member_id uuid, user_id uuid, display_name text, email text, role_keys text[], ' +
          'party_id uuid, active boolean, is_account_owner boolean, person_removed boolean, ' +
          'activated_at timestamp with time zone, can_change boolean)',
      },
      app_project_member_set: {
        ...own,
        args: args['app_project_member_set'],
        volatility: 'v',
        result: 'TABLE(outcome text)',
      },
      app_project_member_deactivate: {
        ...own,
        args: args['app_project_member_deactivate'],
        volatility: 'v',
        result: 'TABLE(outcome text)',
      },
      app_project_join: {
        ...own,
        args: args['app_project_join'],
        volatility: 'v',
        result: 'TABLE(outcome text)',
      },
      app_account_people: {
        ...own,
        args: args['app_account_people'],
        volatility: 's',
        result:
          'TABLE(user_id uuid, display_name text, email text, is_owner boolean, active boolean, ' +
          'person_removed boolean, open_invitations integer, projects jsonb)',
      },
      app_account_person_remove: {
        ...own,
        args: args['app_account_person_remove'],
        volatility: 'v',
        result: 'TABLE(outcome text, projects integer, invitations integer)',
      },
      app_invitation_create: {
        ...own,
        args: args['app_invitation_create'],
        volatility: 'v',
        result: 'TABLE(outcome text, replaced boolean)',
      },
      app_invitation_revoke: {
        ...own,
        args: args['app_invitation_revoke'],
        volatility: 'v',
        result: 'TABLE(outcome text)',
      },
      app_project_invitations: {
        ...own,
        args: args['app_project_invitations'],
        volatility: 's',
        result:
          'TABLE(invitation_id uuid, email text, role_keys text[], party_id uuid, state text, ' +
          'created_at timestamp with time zone, expires_at timestamp with time zone, ' +
          'can_change boolean)',
      },
      app_invitation_preview: {
        ...own,
        args: args['app_invitation_preview'],
        volatility: 'v',
        result:
          'TABLE(outcome text, account_name text, project_name text, role_labels jsonb, ' +
          'party_name text, masked_email text, expires_at timestamp with time zone, ' +
          'timezone text, retry_after_seconds integer)',
      },
      app_invitation_accept: {
        ...own,
        args: args['app_invitation_accept'],
        volatility: 'v',
        result:
          'TABLE(outcome text, project_id uuid, invitation_id uuid, retry_after_seconds integer)',
      },
    })
    for (const [name, a] of Object.entries(args)) {
      expect(APP_OBJECT_ALLOWLIST[`${name}(${a})`], name).toBeTruthy()
      // The person acting comes from the session, never from an argument. p_user_id of a removal is
      // the person acted on.
      const acted = name === 'app_account_person_remove' ? a.replace('p_user_id uuid', '') : a
      expect(acted, name).not.toMatch(/user|actor|level/)
    }
    expect(await appObjectExposureProblems(owner, appUser)).toEqual([])
  })

  it('the helpers and the trigger function: not SECURITY DEFINER, closed to the application', async () => {
    const closed = { ...shared, definer: false, app: false }
    expect(await routines(Object.keys(PEOPLE_HELPERS))).toMatchObject(
      Object.fromEntries(
        Object.entries(PEOPLE_HELPERS).map(([name, args]) => [name, { ...closed, args }]),
      ),
    )
    expect(await routineProblems(owner, appUser)).toEqual([])
    const direct = await codeOf(app, `select app_role_is_restricted('{}')`, [])
    expect(direct).toBe('42501')
  })
})

it('no function declares a variable of the unqualified type record', async () => {
  // A caller's temporary table named record would replace the type (found by the test below).
  const r = await owner.query<{ name: string }>(
    `select proname as name from pg_proc
      where pronamespace = 'public'::regnamespace and prosrc ~* '\\m\\w+\\s+record\\s*;'`,
  )
  expect(r.rows).toEqual([])
})

describe('arguments and isolation level', () => {
  it('QK010 names the argument, never its value', async () => {
    const { boss, projectId } = await installedFirm(app)
    const bad = Buffer.from('kisa')
    const add = (over: object) => () => partyAdd(app, boss.token, projectId, over)
    const update = (over: object) => () => partyUpdate(app, boss.token, projectId, over)
    const cases: readonly [() => Promise<unknown>, string][] = [
      [() => peopleLevel(app, null, projectId), 'p_token_hash'],
      [() => peopleLevel(app, bad, projectId), 'p_token_hash'],
      [() => peopleLevel(app, boss.token, null), 'p_project_id'],
      [() => projectRoles(app, null, projectId), 'p_token_hash'],
      [() => projectRoles(app, boss.token, null), 'p_project_id'],
      ...[partyAdd, partyUpdate].flatMap((call): [() => Promise<unknown>, string][] => [
        [() => call(app, null, projectId), 'p_token_hash'],
        [() => call(app, bad, projectId), 'p_token_hash'],
        [() => call(app, boss.token, null), 'p_project_id'],
      ]),
      ...[add, update].flatMap((call): [() => Promise<unknown>, string][] => [
        [call({ id: null }), 'p_party_id'],
        [call({ name: null }), 'p_name'],
        [call({ name: '   ' }), 'p_name'],
        [call({ name: '...' }), 'p_name'],
        [call({ name: 'Gizli\u202eAd' }), 'p_name'],
        [call({ name: 'x'.repeat(121) }), 'p_name'],
        [call({ kind: null }), 'p_kind'],
        [call({ kind: 'any' }), 'p_kind'],
        [call({ kind: 'Client' }), 'p_kind'],
      ]),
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

  it('the two writers: QK012 outside READ COMMITTED; the readers work in a READ ONLY one', async () => {
    const { boss, projectId } = await installedFirm(app)
    await withClient(db.app, async (client) => {
      for (const level of ['repeatable read', 'serializable']) {
        for (const call of [partyAdd, partyUpdate]) {
          await client.query(`begin isolation level ${level}`)
          const error = (await call(client, boss.token, projectId).catch((e: unknown) => e)) as {
            code: string
          }
          expect(error.code, level).toBe(READ_COMMITTED_REQUIRED)
          await client.query('rollback')
        }
      }
      await client.query('begin read only')
      expect(await peopleLevel(client, boss.token, projectId)).toBe('owner')
      expect(await projectRoles(client, boss.token, projectId)).not.toEqual([])
      await client.query('commit')
    })
  })

  it('an invalid session: no level, no roles, not_authenticated', async () => {
    const { projectId } = await installedFirm(app)
    const token = key32()
    expect(await peopleLevel(app, token, projectId)).toBeNull()
    expect(await projectRoles(app, token, projectId)).toEqual([])
    expect(await partyAdd(app, token, projectId)).toBe('not_authenticated')
    expect(await partyUpdate(app, token, projectId)).toBe('not_authenticated')
  })
})

describe("the caller's temporary tables and types", () => {
  it('change no result', async () => {
    const at = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const party = await newParty(app, at, 'client')
    const stranger = await newUserWithSession(app)
    await withClient(db.app, async (hijacker) => {
      // Planted: the stranger owns the account and is a manager under a definition of their own,
      // and the parties, invitations and records that would answer the other questions.
      await hijacker.query(
        `create temp table account as select '${at.accountId}'::uuid as id, 'active'::text as status;
         create temp table account_member as
           select '${at.accountId}'::uuid as account_id, '${stranger.id}'::uuid as user_id,
                  'owner'::text as account_role, true as active;
         create temp table project as
           select '${at.projectId}'::uuid as id, '${at.accountId}'::uuid as account_id,
                  'archived'::text as status, '${at.projectId}'::uuid as current_definition_id;
         create temp table definition_version as
           select '${at.projectId}'::uuid as id, '${at.projectId}'::uuid as project_id,
                  '{"roles": {"intruder": {}}}'::jsonb as document;
         create temp table project_member as
           select '${at.accountId}'::uuid as account_id, '${at.projectId}'::uuid as project_id,
                  '${stranger.id}'::uuid as user_id, array['intruder'] as role_keys, true as active,
                  '${party}'::uuid as party_id;
         create temp table party (id uuid, account_id uuid, project_id uuid, key text, name text,
           kind text, created_at timestamptz, created_by uuid);
         create temp table invitation (project_id uuid, party_id uuid);
         create temp table record (project_id uuid, party_id uuid);
         create temp table step_point (project_id uuid, party_id uuid);
         create temp table step_instance (project_id uuid, decided_party_id uuid);
         create temp table state_history (project_id uuid, held_by_party_id uuid);
         create temp table operation (id uuid);
         create temp table app_user (id uuid, email text);
         create temp table app_session (user_id uuid, token_hash bytea, revoked_at timestamptz,
           expires_at timestamptz, last_seen_at timestamptz)`,
      )
      for (const type of ['text', 'uuid', 'bytea', 'bool', 'int4', 'jsonb', 'timestamptz']) {
        await hijacker.query(`create temp table ${type} (x int)`)
      }
      const { projectId, boss } = at
      expect(await peopleLevel(hijacker, stranger.token, projectId)).toBeNull()
      expect(await partyAdd(hijacker, stranger.token, projectId)).toBe('not_found')
      expect(await peopleLevel(hijacker, boss.token, projectId)).toBe('owner')
      expect(await peopleLevel(hijacker, manager.token, projectId)).toBe('manager')
      expect(await projectRoles(hijacker, manager.token, projectId)).toEqual(
        await projectRoles(app, manager.token, projectId),
      )
      const id = randomUUID()
      expect(await partyAdd(hijacker, boss.token, projectId, { id })).toBe('created')
      const changed = { id, name: 'Yeni Ad', kind: 'client' }
      expect(await partyUpdate(hijacker, manager.token, projectId, changed)).toBe('updated')
    })
    expect(await membershipOperations(owner, at.projectId)).toHaveLength(3)
  })
})
