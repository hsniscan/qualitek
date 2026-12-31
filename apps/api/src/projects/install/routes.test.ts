// Installing and undoing through HTTP with a small made-up catalog, scripted stores and a scripted
// database: body checks, what happens before the scope opens, and the answers to outcomes a real
// database cannot be brought to give (decision 0012 §3, §6, §7). The flows on a real database are
// in the *.db.test.ts files of this folder.
import type { AccountRole, ProjectScope } from '@qualitek/db/query'
import type { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { PackagesDeps } from '../../app.ts'
import { createInstallCache } from '../../packages/install-cache.ts'
import type { SessionUser } from '../../auth/auth-store.ts'
import type { InstallOutcome } from '../../packages/install-compute.ts'
import { createRateLimiter } from '../../packages/rate-limit.ts'
import { traceOf } from '../../error-trace.ts'
import {
  call,
  captureLogger,
  scriptedProjectStore,
  scriptedStore,
  someUser,
  testApp,
} from '../../test-support/fakes.ts'
import { countingCompute, testPackagesDeps } from '../../test-support/packages.ts'
import { scriptedDb, type ScriptedAnswer } from '../../test-support/scripted-db.ts'
import { isAccountOwner } from '../account-owner.ts'
import type { ScopeRunner } from '../project-route.ts'

const COOKIE = `qk_session=${'A'.repeat(43)}`
const USER = someUser()
const ACCOUNT = '0190a000-0000-7000-8000-0000000000a1'
const PROJECT = '0190a000-0000-7000-8000-0000000000b1'
const INSTALL_ID = '0190a000-0000-7000-8000-0000000000c1'
const REVERT_ID = '0190a000-0000-7000-8000-0000000000c2'
const VERSION = '0190a000-0000-7000-8000-0000000000d1'
const AT = new Date('2026-12-22T10:00:00.000Z')
const INSTALL = `/api/projects/${PROJECT}/install`
const REVERT = `${INSTALL}/revert`

const projectRow = (over: object = {}): object => ({
  id: PROJECT,
  account_id: ACCOUNT,
  name: 'Proje Bir',
  code: null,
  timezone: 'UTC',
  status: 'active',
  current_definition_id: VERSION,
  created_at: AT,
  packages: { base: { version: '1.0.0', label: { tr: 'b', en: 'b' } } },
  installs: 1,
  install_id: INSTALL_ID,
  install_created_at: AT,
  ...over,
})

const lockRow = (definitionId: string | null): object => ({
  outcome: 'locked',
  name: 'Proje Bir',
  status: 'active',
  definition_id: definitionId,
})

const storedInstall = {
  id: INSTALL_ID,
  createdAt: AT,
  decidedBy: USER.userId,
  status: 'applied',
  baseId: null,
  resultId: VERSION,
  revertsId: null,
  packageIds: ['base'],
  reverted: false,
}

/** A database that lets an installation through, unless an earlier answer says otherwise. */
const installing = (...first: readonly ScriptedAnswer[]): readonly ScriptedAnswer[] => [
  ...first,
  { when: /app_project_install_lock/, rows: [lockRow(null)] },
  { when: /^select p\.id, p\.created_at/, rows: [] },
  { when: /^select count\(\*\)::int as n from definition_patch/, rows: [{ n: 0 }] },
  { when: /^insert into definition_version/, rows: [{ id: VERSION }] },
  { when: /^insert into definition_patch/, rows: [{ created_at: AT }] },
  { when: /^insert into operation/ },
  { when: /app_install_set_definition/, rows: [{ outcome: 'activated' }] },
  {
    when: /app_project_install_roles/,
    rows: [{ outcome: 'granted', roleKeys: ['sample_admin'] }],
  },
  { when: /from "project"/, rows: [projectRow()] },
]

/** A database that lets an undo through, unless an earlier answer says otherwise. */
const undoing = (...first: readonly ScriptedAnswer[]): readonly ScriptedAnswer[] => {
  let lookups = 0
  return [
    ...first,
    { when: /app_project_install_lock/, rows: [lockRow(VERSION)] },
    {
      when: /^select p\.id, p\.created_at/,
      // First the undo's own id (not used yet), then the installation.
      get rows() {
        lookups += 1
        return lookups % 2 === 1 ? [] : [storedInstall]
      },
    },
    { when: /^select count\(\*\)::int as n from definition_patch/, rows: [{ n: 1 }] },
    { when: /^select exists \(select 1 from "/, rows: [{ stops: false }] },
    { when: /app_install_set_definition/, rows: [{ outcome: 'emptied' }] },
    { when: /^select count\(\*\)::int as n from project_member/, rows: [{ n: 1 }] },
    { when: /^insert into definition_patch/, rows: [{ id: REVERT_ID }] },
    { when: /^select id from operation/, rows: [{ id: VERSION }] },
    { when: /^insert into operation/ },
    { when: /app_project_uninstall_roles/, rows: [{ outcome: 'cleared', rolesCleared: 1 }] },
    {
      when: /from "project"/,
      rows: [projectRow({ current_definition_id: null, packages: null, install_id: null })],
    },
  ]
}

interface Options {
  readonly answers?: readonly ScriptedAnswer[]
  readonly packages?: Partial<PackagesDeps>
  /** The role app_my_accounts gives; the scope's role is the same unless given. */
  readonly role?: AccountRole | null
  readonly scopeRole?: AccountRole | null
  readonly hasDefinition?: boolean
  readonly visible?: boolean
  readonly user?: SessionUser
}

interface Fixture {
  readonly app: Hono
  readonly calls: string[]
  readonly statements: string[]
  readonly rollbacks: () => number
  readonly lines: () => Record<string, unknown>[]
}

function fixture(options: Options = {}): Fixture {
  const calls: string[] = []
  const role = options.role === undefined ? 'owner' : options.role
  const user = options.user ?? USER
  const { tx, statements } = scriptedDb(options.answers ?? installing())
  const scope: ProjectScope = {
    userId: user.userId,
    accountId: ACCOUNT,
    projectId: PROJECT,
    accountRole: options.scopeRole === undefined ? role : options.scopeRole,
    isMember: true,
    roleKeys: [],
    partyId: null,
    projectStatus: 'active',
    hasDefinition: options.hasDefinition === true,
    definitionVersionId: options.hasDefinition === true ? VERSION : null,
  }
  let rollbacks = 0
  const runScope: ScopeRunner = async (_request, fn) => {
    calls.push('runScope')
    try {
      return { value: await fn(tx, scope) }
    } catch (error) {
      rollbacks += 1
      throw error
    }
  }
  const log = captureLogger()
  const app = testApp({
    store: scriptedStore({ sessionUser: () => Promise.resolve(user) }),
    logger: log.logger,
    packages: testPackagesDeps(options.packages),
    projects: {
      runScope,
      store: scriptedProjectStore({
        myAccounts: () => {
          calls.push('myAccounts')
          return Promise.resolve([{ id: ACCOUNT, name: 'Örnek Firma', status: 'active', role }])
        },
        myProjects: () => {
          calls.push('myProjects')
          const project = {
            id: PROJECT,
            accountId: ACCOUNT,
            name: 'Proje Bir',
            code: null,
            timezone: 'UTC',
            status: 'active' as const,
            hasDefinition: options.hasDefinition === true,
            createdAt: AT,
            isDemo: false,
            demoReady: false,
          }
          return Promise.resolve(options.visible === false ? [] : [project])
        },
      }),
    },
  })
  return {
    app,
    calls,
    statements,
    rollbacks: () => rollbacks,
    lines: () => log.lines.map((line) => JSON.parse(line) as Record<string, unknown>),
  }
}

const post = (f: Fixture, path: string, body: unknown): Promise<Response> =>
  call(f.app, path, { body, cookie: COOKIE })
const install = (
  f: Fixture,
  packages: unknown = ['base'],
  id: unknown = INSTALL_ID,
): Promise<Response> => post(f, INSTALL, { id, packages })
const revert = (
  f: Fixture,
  body: unknown = { id: REVERT_ID, installId: INSTALL_ID },
): Promise<Response> => post(f, REVERT, body)

const failure = (code: string, details?: unknown): unknown => ({
  success: false,
  data: null,
  error: details === undefined ? { code } : { code, details },
})

describe('GET /api/packages', () => {
  it('lists the catalog in its order, from memory', async () => {
    const f = fixture()
    const res = await call(f.app, '/api/packages', { cookie: COOKIE })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const label = (id: string): object => ({ tr: `${id} paketi`, en: `${id} package` })
    const common = { version: '1.0.0', kind: 'discipline' }
    expect(await res.json()).toEqual({
      success: true,
      error: null,
      data: {
        packages: [
          { id: 'base', ...common, label: label('base'), requires: [] },
          { id: 'middle', ...common, label: label('middle'), requires: ['base'] },
          { id: 'top', ...common, label: label('top'), requires: ['base', 'middle'] },
        ],
      },
    })
    expect(f.calls).toEqual([])
  })
})

describe('the bodies', () => {
  it.each<[string, unknown, string]>([
    ['missing', undefined, 'required'],
    ['null', null, 'required'],
    ['empty', [], 'required'],
    ['not a list', 'base', 'invalid'],
    ['an object', { 0: 'base' }, 'invalid'],
    ['longer than the catalog', ['base', 'middle', 'top', 'base'], 'invalid'],
    ['holding something that is not text', ['base', 1], 'invalid'],
    ['repeating an id', ['base', 'base'], 'duplicate'],
    ['naming an unknown package', ['base', 'nope'], 'unknown'],
    ['a path', ['../core'], 'unknown'],
    ['constructor', ['constructor'], 'unknown'],
    ['__proto__', ['__proto__'], 'unknown'],
    ['another letter case', ['BASE'], 'unknown'],
  ])('packages %s: 400, nothing called', async (_name, packages, rule) => {
    const f = fixture()
    const res = await post(f, INSTALL, { id: INSTALL_ID, packages })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual(
      failure('validation_failed', { fields: [{ field: 'packages', rule }] }),
    )
    expect(f.calls).toEqual([])
  })

  it('a bad id is named with the rest; the undo names its two ids', async () => {
    const f = fixture()
    const both = await install(f, [], 'x')
    expect(await both.json()).toEqual(
      failure('validation_failed', {
        fields: [
          { field: 'id', rule: 'invalid' },
          { field: 'packages', rule: 'required' },
        ],
      }),
    )
    const undo = await revert(f, { id: 1 })
    expect(undo.status).toBe(400)
    expect(await undo.json()).toEqual(
      failure('validation_failed', {
        fields: [
          { field: 'id', rule: 'invalid' },
          { field: 'installId', rule: 'invalid' },
        ],
      }),
    )
    expect(f.calls).toEqual([])
  })
})

describe('before the scope', () => {
  it('a project the person cannot see is 404, a member who is no owner 403; no scope', async () => {
    for (const send of [install, revert]) {
      const hidden = fixture({ visible: false })
      const missing = await send(hidden)
      expect(missing.status).toBe(404)
      expect(await missing.json()).toEqual(failure('not_found'))
      const member = fixture({ role: 'member' })
      const refused = await send(member)
      expect(refused.status).toBe(403)
      expect(await refused.json()).toEqual(failure('forbidden'))
      expect([...hidden.calls, ...member.calls]).not.toContain('runScope')
    }
  })

  it.each<AccountRole | null>(['owner', 'project_manager', 'member', null])(
    'role %s: the check before the scope and the one inside decide alike',
    async (role) => {
      const allowed = isAccountOwner(role)
      expect(allowed).toBe(role === 'owner')
      for (const send of [install, revert]) {
        const outside = fixture({ role, scopeRole: 'owner', answers: installing() })
        const inside = fixture({ role: 'owner', scopeRole: role, answers: installing() })
        expect((await send(outside)).status === 403).toBe(!allowed)
        expect((await send(inside)).status === 403).toBe(!allowed)
        // Refused inside: before any statement, so nothing is locked.
        if (!allowed) expect(inside.statements).toEqual([])
      }
    },
  )

  it('the 21st request in an hour is 429 with Retry-After, before the project is looked at', async () => {
    let time = 0
    const limiter = createRateLimiter({ now: () => time })
    const f = fixture({ visible: false, packages: { limiter } })
    // Installing and undoing count together.
    for (let i = 0; i < 20; i += 1) {
      time += 60_000
      expect((await (i % 2 === 0 ? install(f) : revert(f))).status).toBe(404)
    }
    f.calls.length = 0
    for (const send of [install, revert]) {
      const res = await send(f)
      expect(res.status).toBe(429)
      expect(res.headers.get('retry-after')).toBe('2460')
      expect(await res.json()).toEqual(failure('rate_limited', { retryAfterSeconds: 2460 }))
    }
    expect(f.calls).toEqual([])
    expect(f.lines().filter((l) => l['message'] === 'install rate limited')).toEqual([
      expect.objectContaining({ level: 'warn', userId: USER.userId }),
      expect.objectContaining({ level: 'warn', userId: USER.userId }),
    ])
    time += 3600_000
    expect((await install(f)).status).toBe(404)
  })

  it('the limit is per person: two projects of one person share it, two people in one project do not', async () => {
    const limiter = createRateLimiter({ now: () => 0, limit: 2 })
    const first = fixture({ visible: false, packages: { limiter } })
    const second = fixture({ visible: false, packages: { limiter }, user: someUser() })
    const other = `/api/projects/${ACCOUNT}/install`
    const send = async (f: Fixture, path: string): Promise<number> =>
      (await post(f, path, { id: INSTALL_ID, packages: ['base'] })).status
    expect(await send(first, INSTALL)).toBe(404)
    expect(await send(first, other)).toBe(404)
    expect([await send(first, INSTALL), await send(first, other)]).toEqual([429, 429])
    expect([await send(second, INSTALL), await send(second, INSTALL)]).toEqual([404, 404])
    expect(await send(second, INSTALL)).toBe(429)
  })

  it('a refused body does not count towards the limit', async () => {
    const f = fixture({
      visible: false,
      packages: { limiter: createRateLimiter({ now: () => 0, limit: 1 }) },
    })
    for (let i = 0; i < 3; i += 1) expect((await install(f, [])).status).toBe(400)
    expect((await install(f)).status).toBe(404)
  })

  it('every order of the same packages is one set: computed once', async () => {
    const { compute, sets } = countingCompute()
    const f = fixture({ packages: { installs: createInstallCache({ compute }) } })
    for (const order of [
      ['top', 'middle', 'base'],
      ['base', 'middle', 'top'],
      ['middle', 'top', 'base'],
    ]) {
      expect((await install(f, order)).status).toBe(201)
    }
    expect(sets).toEqual(['base,middle,top'])
  })

  it('an installed project never costs a computation', async () => {
    const { compute, sets } = countingCompute()
    const f = fixture({
      hasDefinition: true,
      packages: { installs: createInstallCache({ compute }) },
      answers: installing({ when: /app_project_install_lock/, rows: [lockRow(VERSION)] }),
    })
    for (let i = 0; i < 5; i += 1) {
      const res = await install(f, ['base', 'middle'])
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual(failure('already_installed'))
    }
    expect(sets).toEqual([])
  })

  it('undone meanwhile: 409 state_changed without a cached set, 201 with one', async () => {
    const { compute, sets } = countingCompute()
    const installs = createInstallCache({ compute })
    const f = fixture({ hasDefinition: true, packages: { installs } })
    const changed = await install(f)
    expect(changed.status).toBe(409)
    expect(await changed.json()).toEqual(failure('state_changed'))
    installs.resolve(['base'])
    expect((await install(f)).status).toBe(201)
    expect(sets).toEqual(['base'])
  })
})

describe('a set that cannot be installed', () => {
  const withOutcome = (outcome: InstallOutcome): { f: Fixture; sets: string[] } => {
    const { compute, sets } = countingCompute(() => outcome)
    return { f: fixture({ packages: { installs: createInstallCache({ compute }) } }), sets }
  }

  it('is 422 with the coded problems; the log gets codes and places, no text', async () => {
    const { f, sets } = withOutcome({
      kind: 'rejected',
      problems: [
        { code: 'requirement_missing', package: 'top', requires: 'base' },
        { code: 'invalid_definition' },
      ],
      logged: [{ code: 'ref.unknown', where: 'views.v' }],
    })
    for (let i = 0; i < 2; i += 1) {
      const res = await install(f, ['top'])
      expect(res.status).toBe(422)
      expect(await res.json()).toEqual(
        failure('install_rejected', {
          problems: [
            { code: 'requirement_missing', package: 'top', requires: 'base' },
            { code: 'invalid_definition' },
          ],
        }),
      )
    }
    // The refusal is remembered too.
    expect(sets).toEqual(['top'])
    expect(f.calls).not.toContain('runScope')
    const line = f.lines()[0]
    expect(line).toEqual({
      time: expect.any(String) as string,
      level: 'warn',
      message: 'package install rejected',
      userId: USER.userId,
      projectId: PROJECT,
      codes: ['requirement_missing', 'invalid_definition'],
      invalid: [{ code: 'ref.unknown', where: 'views.v' }],
    })
  })

  it("is 500 with an error line when the fault is the server's, computed once", async () => {
    const { f, sets } = withOutcome({ kind: 'internal', reason: 'patch_differs' })
    for (let i = 0; i < 2; i += 1) {
      const res = await install(f)
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual(failure('internal_error'))
    }
    expect(sets).toEqual(['base'])
    expect(f.lines()).toEqual(
      Array(2).fill(
        expect.objectContaining({
          level: 'error',
          message: 'package install broken',
          reason: 'patch_differs',
        }),
      ),
    )
  })
})

describe('an unexpected error while a set is computed', () => {
  it('is logged with what broke and where, without quoted values, and only answered with 500', async () => {
    const trace = traceOf(new TypeError("Cannot read 'gizli' of x"))
    const { compute } = countingCompute(() => ({ kind: 'internal', reason: 'TypeError', trace }))
    const f = fixture({ packages: { installs: createInstallCache({ compute }) } })
    const res = await install(f)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual(failure('internal_error'))
    const line = f.lines()[0]
    expect(line).toMatchObject({
      level: 'error',
      message: 'package install broken',
      reason: 'TypeError',
      trace: { message: 'Cannot read …' },
    })
    expect(JSON.stringify(line)).toContain('routes.test.ts:')
    expect(JSON.stringify(line)).not.toContain('gizli')
  })
})

describe('the outcomes of the database functions', () => {
  const locks = { when: /app_project_install_lock/ }
  const sets = { when: /app_install_set_definition/ }
  const grants = { when: /app_project_install_roles/ }
  const clears = { when: /app_project_uninstall_roles/ }
  const outcome = (name: string): object => ({
    outcome: name,
    name: null,
    status: null,
    definition_id: null,
    roleKeys: null,
    rolesCleared: null,
  })

  it.each<['install' | 'revert', 'lock' | 'definition' | 'roles', string, number, string]>([
    ['install', 'lock', 'not_authenticated', 401, 'not_authenticated'],
    ['install', 'lock', 'not_found', 404, 'not_found'],
    ['install', 'lock', 'forbidden', 403, 'forbidden'],
    ['install', 'lock', 'a_new_word', 500, 'internal_error'],
    ['install', 'definition', 'not_authenticated', 401, 'not_authenticated'],
    ['install', 'definition', 'not_found', 404, 'not_found'],
    ['install', 'definition', 'forbidden', 403, 'forbidden'],
    ['install', 'definition', 'invalid_install', 500, 'internal_error'],
    // The answer to the other request: the patch was not the one meant.
    ['install', 'definition', 'emptied', 500, 'internal_error'],
    ['install', 'roles', 'not_authenticated', 401, 'not_authenticated'],
    ['install', 'roles', 'not_found', 404, 'not_found'],
    ['install', 'roles', 'forbidden', 403, 'forbidden'],
    ['install', 'roles', 'member_inactive', 409, 'member_inactive'],
    ['install', 'roles', 'no_admin_role', 500, 'internal_error'],
    ['install', 'roles', 'invalid_install', 500, 'internal_error'],
    ['revert', 'lock', 'not_authenticated', 401, 'not_authenticated'],
    ['revert', 'lock', 'not_found', 404, 'not_found'],
    ['revert', 'lock', 'forbidden', 403, 'forbidden'],
    ['revert', 'definition', 'not_authenticated', 401, 'not_authenticated'],
    ['revert', 'definition', 'not_found', 404, 'not_found'],
    ['revert', 'definition', 'forbidden', 403, 'forbidden'],
    ['revert', 'definition', 'invalid_revert', 500, 'internal_error'],
    ['revert', 'definition', 'activated', 500, 'internal_error'],
    ['revert', 'roles', 'not_authenticated', 401, 'not_authenticated'],
    ['revert', 'roles', 'not_found', 404, 'not_found'],
    ['revert', 'roles', 'forbidden', 403, 'forbidden'],
    ['revert', 'roles', 'in_use', 409, 'install_in_use'],
    ['revert', 'roles', 'invalid_revert', 500, 'internal_error'],
  ])('%s, %s answering %s: %i %s, rolled back', async (route, step, name, status, code) => {
    const roles = route === 'install' ? grants : clears
    const answer = {
      ...{ lock: locks, definition: sets, roles }[step],
      rows: [outcome(name)],
    }
    const f = fixture({ answers: route === 'install' ? installing(answer) : undoing(answer) })
    const res = await (route === 'install' ? install(f) : revert(f))
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual(failure(code))
    expect(f.rollbacks()).toBe(1)
    const errors = f.lines().filter((l) => l['level'] === 'error')
    expect(errors).toEqual(
      status === 500
        ? [expect.objectContaining({ message: 'package install broken', reason: name })]
        : [],
    )
    expect(f.lines().some((l) => l['level'] === 'info')).toBe(false)
    // Nothing more is asked of the database after a refusal.
    expect(f.statements.at(-1)).toMatch(answer.when)
  })

  it.each([[['other_role']], [['sample_admin', 'other_role']], [[]], [null]])(
    'granted roles %j that are not the ones in the patch: 500, rolled back',
    async (roleKeys) => {
      const f = fixture({
        answers: installing({ ...grants, rows: [{ outcome: 'granted', roleKeys }] }),
      })
      expect((await install(f)).status).toBe(500)
      expect(f.rollbacks()).toBe(1)
      expect(f.lines()).toEqual([expect.objectContaining({ reason: 'roles_differ' })])
    },
  )

  it('another number of cleared roles than the patch says: 500, rolled back', async () => {
    const f = fixture({
      answers: undoing({ ...clears, rows: [{ outcome: 'cleared', rolesCleared: 2 }] }),
    })
    expect((await revert(f)).status).toBe(500)
    expect(f.rollbacks()).toBe(1)
    expect(f.lines()).toEqual([expect.objectContaining({ reason: 'roles_differ' })])
  })

  it.each([[[]], [[{ id: VERSION }, { id: ACCOUNT }]]])(
    'an installation without exactly one operation: 500, rolled back',
    async (rows) => {
      const f = fixture({ answers: undoing({ when: /^select id from operation/, rows }) })
      expect((await revert(f)).status).toBe(500)
      expect(f.rollbacks()).toBe(1)
    },
  )
})

describe('the order of the writes', () => {
  /** The statements by what they do, in the order they ran. */
  const steps = (f: Fixture): string[] =>
    f.statements.map(
      (s) =>
        /app_(?:project|install)_\w+/.exec(s)?.[0] ??
        /^(insert into \w+|update "?\w+)/.exec(s)?.[0] ??
        /^select exists \(select 1 from "(\w+)"/.exec(s)?.[1] ??
        'read',
    )

  it('installs: the lock first, the roles last before the answer is read', async () => {
    const f = fixture()
    expect((await install(f)).status).toBe(201)
    expect(steps(f)).toEqual([
      'app_project_install_lock',
      'read',
      'read',
      'insert into definition_version',
      'insert into definition_patch',
      'insert into operation',
      'app_install_set_definition',
      'app_project_install_roles',
      'read',
    ])
  })

  it('undoes: every table asked in order, the definition emptied before the roles', async () => {
    const f = fixture({ answers: undoing() })
    expect((await revert(f)).status).toBe(201)
    expect(steps(f)).toEqual([
      'app_project_install_lock',
      'read',
      'read',
      'read',
      'record',
      'party',
      'invitation',
      'sequence_counter',
      'import_run',
      'import_mapping',
      'definition_version',
      'definition_patch',
      'operation',
      'read',
      'insert into definition_patch',
      'read',
      'insert into operation',
      'app_install_set_definition',
      'app_project_uninstall_roles',
      'read',
    ])
  })

  it('stops at the first table that holds something', async () => {
    const f = fixture({
      answers: undoing({ when: /from "party" t/, rows: [{ stops: true }] }),
    })
    const res = await revert(f)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('install_in_use'))
    expect(steps(f).slice(-2)).toEqual(['record', 'party'])
  })
})

describe('canRevert and the queries behind it', () => {
  const view = (f: Fixture): Promise<Response> =>
    call(f.app, `/api/projects/${PROJECT}`, { cookie: COOKIE })
  const stops = (f: Fixture): number =>
    f.statements.filter((s) => s.startsWith('select exists')).length
  const answers = (row: object, stop = false): readonly ScriptedAnswer[] => [
    { when: /^select exists \(select 1 from "/, rows: [{ stops: stop }] },
    { when: /from "project"/, rows: [row] },
  ]

  it('an owner of an installed project: true after all nine queries, false after the first hit', async () => {
    const free = fixture({ answers: answers(projectRow()) })
    expect(await (await view(free)).json()).toMatchObject({
      data: {
        project: { remainingInstalls: 4 },
        install: {
          id: INSTALL_ID,
          createdAt: AT.toISOString(),
          remainingInstalls: 4,
          canRevert: true,
        },
      },
    })
    expect(stops(free)).toBe(9)
    const used = fixture({ answers: answers(projectRow(), true) })
    expect(await (await view(used)).json()).toMatchObject({
      data: { install: { canRevert: false } },
    })
    expect(stops(used)).toBe(1)
  })

  it.each<[string, Options, object, number]>([
    ['someone who is not an owner', { role: 'member' }, projectRow(), 4],
    ['a member of the project only', { role: null }, projectRow(), 4],
    ['an archived project', {}, projectRow({ status: 'archived' }), 4],
    ['the last installation', {}, projectRow({ installs: 5 }), 0],
  ])('%s: false without a single query', async (_name, options, row, remaining) => {
    const f = fixture({ ...options, answers: answers(row) })
    const res = await view(f)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      data: {
        project: { remainingInstalls: remaining },
        install: { remainingInstalls: remaining, canRevert: false },
      },
    })
    expect(stops(f)).toBe(0)
  })

  it('without an installation: install is null, remainingInstalls is still there for everyone', async () => {
    const row = projectRow({
      current_definition_id: null,
      packages: null,
      installs: 2,
      install_id: null,
      install_created_at: null,
    })
    for (const role of ['owner', 'member', null] as const) {
      const f = fixture({ role, answers: answers(row) })
      expect(await (await view(f)).json()).toMatchObject({
        data: {
          project: { packages: [], remainingInstalls: 3, setupPending: true },
          install: null,
        },
      })
      expect(stops(f)).toBe(0)
    }
  })

  it('packages come in catalog order; ones the catalog no longer has last, by id', async () => {
    const entry = (n: string): object => ({ version: n, label: { tr: n, en: n }, requires: {} })
    const f = fixture({
      answers: answers(
        projectRow({
          packages: { zz: entry('9'), top: entry('3'), aa: entry('8'), base: entry('1') },
        }),
      ),
    })
    const body = (await (await view(f)).json()) as { data: { project: { packages: unknown } } }
    expect(body.data.project.packages).toEqual([
      { id: 'base', version: '1', label: { tr: '1', en: '1' } },
      { id: 'top', version: '3', label: { tr: '3', en: '3' } },
      { id: 'aa', version: '8', label: { tr: '8', en: '8' } },
      { id: 'zz', version: '9', label: { tr: '9', en: '9' } },
    ])
  })
})
