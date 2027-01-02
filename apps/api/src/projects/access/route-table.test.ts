// The route table (decision 0014 §11): every route of the server, by hand, against what is really
// registered. A new route fails here until somebody writes it down: inside a project with who may
// call it, outside one with the reason why it has no gate. Then each row is called by four kinds of
// people, and a refusal must not reach the handler.
import type { JsonObject } from '@qualitek/definition'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { AuthEnv } from '../../auth/routes.ts'
import { cookieSettings } from '../../auth/session-token.ts'
import {
  call,
  scriptedStore,
  TEST_ORIGIN,
  testApp,
  testReader,
  unexpectedScope,
} from '../../test-support/fakes.ts'
import { failure } from '../../test-support/installs.ts'
import {
  answering,
  COOKIE,
  INVITATION,
  inProject,
  PARTY,
  peopleFixture,
  USER,
  VERSION,
  WRITES,
  type FixtureOptions,
  type PeopleFixture,
} from '../../test-support/people.ts'
import { createChangeSlots } from '../change-slots.ts'
import {
  SAMPLE_ROLES,
  SAMPLE_RULED,
  SAMPLE_RULES,
  SAMPLE_TYPE,
  SAMPLE_VIEW,
  sampleDefinition,
  UNLISTED_VIEW,
  withRules,
  withTables,
} from '../../test-support/sample-definition.ts'
import { PROJECT_ROUTE_PREFIX, projectRoute, registeredRoute, replyOk } from '../project-route.ts'
import { locksProject, type RouteAccess } from './route-access.ts'

/** Who may call a route, as the table writes it. */
const inWords = (access: RouteAccess): string => {
  switch (access.kind) {
    case 'people':
    case 'definition':
      return `${access.kind} ${access.level}`
    case 'record':
      return `record ${access.action}`
    case 'records':
      return access.people === true ? 'records with people' : 'records'
    default:
      return access.kind
  }
}

interface Row {
  readonly access: string
  readonly mode: 'read' | 'write'
  /** Only a route that writes records locks the project in its scope (decision 0011 §4). */
  readonly locks: boolean
  /** Required for the kinds that ask nothing (project) or leave the asking to the handler (records). */
  readonly reason?: string
}

const read = (access: string, reason?: string): Row => ({
  access,
  mode: 'read',
  locks: false,
  ...(reason === undefined ? {} : { reason }),
})
const write = (access: string): Row => ({ access, mode: 'write', locks: false })
const writeRecords = (access: string, reason?: string): Row => ({
  ...{ access, mode: 'write', locks: true },
  ...(reason === undefined ? {} : { reason }),
})

const FILLS =
  'The rules of a table are for several types; the engine asks for the rights to all of them.'

const UPLOAD =
  'Of which type an upload is only its row says; the engine asks whose it is and for the rights to what it wrote.'

const INSIDE: Readonly<Record<string, Row>> = {
  'GET ': read(
    'project',
    'The summary every member may see: name, state, packages, and what this person may do.',
  ),
  'POST /install': write('account_owner'),
  'POST /install/template': write('account_owner'),
  'POST /install/revert': write('account_owner'),
  'GET /people': read('people manager'),
  'POST /parties': write('people manager'),
  'POST /parties/update': write('people manager'),
  'POST /invitations': write('people manager'),
  'POST /invitations/revoke': write('people manager'),
  'POST /members/update': write('people manager'),
  'POST /members/deactivate': write('people manager'),
  'POST /members/join': write('people owner'),
  'GET /roles': read('definition view'),
  'POST /roles/change': write('roles'),
  'POST /roles/revert': write('roles'),
  'GET /templates': read('roles'),
  'POST /templates': write('roles'),
  'GET /views/:viewId': read('view'),
  // the person's own arrangement of the table, and nothing of the project
  'POST /views/:viewId/arrangement': write('view'),
  'GET /views/:viewId/design': read('roles'),
  'GET /views/:viewId/columns/:field': read('roles'),
  'POST /views/:viewId/columns': write('roles'),
  'GET /views/:viewId/new-columns': read('roles'),
  'POST /views/:viewId/columns/many': write('roles'),
  'POST /views/:viewId/columns/archive-many': write('roles'),
  'POST /views/:viewId/columns/rename': write('roles'),
  'POST /views/:viewId/columns/archive': write('roles'),
  'GET /views/:viewId/archived-columns': read('roles'),
  'POST /views/:viewId/columns/restore': write('roles'),
  'POST /views/:viewId/columns/options': write('roles'),
  'POST /views/:viewId/columns/places': write('roles'),
  'POST /views/:viewId/groups/:group/fields': write('roles'),
  'POST /views/:viewId/layout': write('roles'),
  'POST /views/:viewId/columns/revert': write('roles'),
  'GET /cards/:type': read('record read'),
  'GET /cards/:type/design': read('roles'),
  'POST /cards/:type/layout': write('roles'),
  'POST /cards/:type/layout/revert': write('roles'),
  'GET /records/:type/texts': read('record read'),
  'POST /records/:type/texts/bind/check': read('record read'),
  'POST /records/:type/texts/bind': writeRecords('record update'),
  'POST /records/:type/proposals/list': read('record read'),
  'GET /records/:type/proposals/count': read('record read'),
  'GET /records/:type/proposals/groups': read('record read'),
  'POST /records/:type/proposals/accept': writeRecords('record update'),
  'POST /records/:type/proposals/reject': writeRecords('record update'),
  // it changes no record, and takes its turn with those that do
  'POST /records/:type/proposals/withdraw': writeRecords('record update'),
  'GET /records/:type/:id': read('record read'),
  'GET /records/:type/:id/linked': read('record read'),
  'GET /records/:type/:id/history': read('record read'),
  'GET /operations': read(
    'records with people',
    'An operation is about several types; the engine asks for the right to read each.',
  ),
  'POST /operations/:operationId/revert': writeRecords(
    'records with people',
    'What the operation did says which rights undoing takes; the engine asks for them, record by record.',
  ),
  'GET /fills/:table': read('records', FILLS),
  'POST /fills/:table/apply': writeRecords('records', FILLS),
  'POST /records/:type/query': read('record read'),
  'POST /records/:type/count': read('record read'),
  'POST /records/:type/export': read('record export'),
  'POST /records/:type/export/rows': read('record export'),
  'POST /records/:type/export/open': read('record read'),
  'POST /records/:type/options': read('record read'),
  'POST /records/:type/import/compare': read('record read'),
  'POST /records/:type/import/opens': read('record read'),
  'GET /records/:type/import/mappings': read('record read'),
  'PUT /records/:type/import/mappings/:mappingId': writeRecords('record import'),
  'POST /record-search': read(
    'records',
    'A number does not say of which type it is; the handler gives the grant of each type the person reads.',
  ),
  'POST /records/:type/create': writeRecords('record create'),
  'POST /records/:type/:id/update': writeRecords('record update'),
  'POST /records/:type/:id/doubt': writeRecords('record update'),
  'POST /records/:type/:id/delete': writeRecords('record delete'),
  'POST /records/:type/:id/restore': writeRecords('record delete'),
  'POST /records/:type/batch': writeRecords(
    'records',
    'One request may open, change and delete; the handler asks for the right of each.',
  ),
  'PUT /imports/:runId': writeRecords('record import'),
  // a company is no record: the right is that of the page of the companies
  'POST /imports/:runId/parties': write('people manager'),
  'GET /imports/:runId': read('records', UPLOAD),
  'POST /imports/:runId/stop': writeRecords('records', UPLOAD),
  'POST /imports/:runId/chunks/:part': writeRecords('records', UPLOAD),
  'POST /imports/:runId/undo/check': writeRecords('records with people', UPLOAD),
  'POST /imports/:runId/undo': writeRecords('records with people', UPLOAD),
}

const BY_FUNCTION = 'Works outside any project; its database function asks who is calling.'

/** Routes without a gate, each with the reason. */
const OUTSIDE: Readonly<Record<string, string>> = {
  'GET /api/health': 'Says only whether the server and the database answer.',
  'GET /api/auth/options': 'What the sign-in page needs before anybody has signed in.',
  'POST /api/auth/register': 'Before there is a session.',
  'POST /api/auth/login': 'Before there is a session.',
  'POST /api/auth/logout': 'Ends the session it is called with.',
  'GET /api/auth/me': 'The person themselves.',
  'POST /api/invitations/preview': 'Whoever has the link; the key in it is the permission.',
  'POST /api/invitations/accept': 'The invited person, who is not in the project yet.',
  'GET /api/accounts/:accountId/people': BY_FUNCTION,
  'POST /api/accounts/:accountId/owners/add': BY_FUNCTION,
  'POST /api/accounts/:accountId/owners/remove': BY_FUNCTION,
  'POST /api/accounts/:accountId/people/remove': BY_FUNCTION,
  'GET /api/packages': 'The catalog, the same for everybody who has signed in.',
  'GET /api/projects': 'The accounts and projects of the person, as the database lists them.',
  'POST /api/accounts': 'Everybody who has signed in may open one; its function counts.',
  'POST /api/accounts/:accountId/projects': BY_FUNCTION,
  'POST /api/accounts/:accountId/projects/:projectId/delete': BY_FUNCTION,
  'POST /api/accounts/:accountId/projects/:projectId/restore': BY_FUNCTION,
  'GET /api/accounts/:accountId/templates': BY_FUNCTION,
  'POST /api/accounts/:accountId/templates/:templateId/rename': BY_FUNCTION,
  'POST /api/accounts/:accountId/templates/:templateId/remove': BY_FUNCTION,
  'POST /api/accounts/:accountId/close': BY_FUNCTION,
  'POST /api/accounts/:accountId/reopen': BY_FUNCTION,
  'POST /api/accounts/:accountId/demo':
    'Its function asks who is calling; what is written into the project goes through its scope.',
  'POST /api/accounts/:accountId/demo/:projectId/delete': BY_FUNCTION,
}

/**
 * The middlewares of app.ts, each as often as it is there: the headers, then the check of origin and
 * type and the limit of the body. One more could answer a request before any route sees it. The last
 * one only compresses the answer of the lists (decision 0021 §3).
 */
const MIDDLEWARE = [
  ...['ALL /*', 'ALL /api/*', 'ALL /api/*'],
  'ALL /api/projects/:projectId/records/:type/query',
]

const isInside = (path: string): boolean =>
  path === PROJECT_ROUTE_PREFIX || path.startsWith(`${PROJECT_ROUTE_PREFIX}/`)

/** What is wrong with the routes of an application, a line each; none when the tables fit. */
function problemsOf(app: Hono): readonly string[] {
  const seen = new Set<string>()
  const problems = app.routes.flatMap(({ method, path, handler }) => {
    const name = `${method} ${path}`
    if (MIDDLEWARE.includes(name)) return []
    if (!isInside(path)) {
      seen.add(name)
      return Object.hasOwn(OUTSIDE, name) ? [] : [`${name}: not listed as a route without a gate`]
    }
    const key = `${method} ${path.slice(PROJECT_ROUTE_PREFIX.length)}`
    seen.add(key)
    const route = registeredRoute(handler)
    if (route === undefined) return [`${name}: not registered with projectRoute`]
    const row = Object.hasOwn(INSIDE, key) ? INSIDE[key] : undefined
    if (row === undefined) return [`${name}: not in the table`]
    const { access, mode } = route
    const is = `${inWords(access)}, ${mode}, locks: ${String(locksProject(access, mode))}`
    const expected = `${row.access}, ${row.mode}, locks: ${String(row.locks)}`
    if (is !== expected) return [`${name}: ${is}; the table says ${expected}`]
    const needsReason = access.kind === 'project' || access.kind === 'records'
    return needsReason && row.reason === undefined ? [`${name}: needs a reason`] : []
  })
  const middleware = app.routes
    .map(({ method, path }) => `${method} ${path}`)
    .filter((name) => MIDDLEWARE.includes(name))
    .join(', ')
  const layers =
    middleware === MIDDLEWARE.join(', ') ? [] : [`the middlewares are: ${middleware || 'none'}`]
  const gone = [...Object.keys(INSIDE), ...Object.keys(OUTSIDE)].filter((name) => !seen.has(name))
  return [
    ...new Set([
      ...layers,
      ...problems,
      ...gone.map((name) => `${name}: in a table and not registered`),
    ]),
  ]
}

describe('the route table', () => {
  it('fits the routes of the server', () => {
    expect(problemsOf(testApp())).toEqual([])
  })

  /** The server with more routes, as somebody who forgot the table would leave it. */
  const withMore = (more: (app: Hono<AuthEnv>) => void): Hono => {
    const app = testApp()
    const extra = new Hono<AuthEnv>()
    more(extra)
    app.route('/', extra)
    return app
  }
  const deps = {
    sessions: scriptedStore(),
    cookie: cookieSettings(TEST_ORIGIN),
    runScope: unexpectedScope,
    changes: createChangeSlots(),
    reader: testReader(),
  }

  it.each<[string, string, (app: Hono<AuthEnv>) => void]>([
    [
      'inside a project, past projectRoute',
      `GET ${PROJECT_ROUTE_PREFIX}/raw: not registered with projectRoute`,
      (app) => app.get(`${PROJECT_ROUTE_PREFIX}/raw`, (c) => c.text('x')),
    ],
    [
      'inside a project, for every method',
      `ALL ${PROJECT_ROUTE_PREFIX}/raw: not registered with projectRoute`,
      (app) => app.all(`${PROJECT_ROUTE_PREFIX}/raw`, (c) => c.text('x')),
    ],
    [
      'before every route, as a middleware that may answer itself',
      `the middlewares are: ${[...MIDDLEWARE, 'ALL /api/*'].join(', ')}`,
      (app) => app.use('/api/*', (c) => Promise.resolve(c.text('x'))),
    ],
    [
      'before a route that is in the table',
      `GET ${PROJECT_ROUTE_PREFIX}/people: not registered with projectRoute`,
      (app) => app.get(`${PROJECT_ROUTE_PREFIX}/people`, (c) => c.text('x')),
    ],
    [
      'open to everyone in the project',
      `GET ${PROJECT_ROUTE_PREFIX}/all: not in the table`,
      (app) => {
        projectRoute(app, deps, {
          method: 'get',
          path: '/all',
          mode: 'read',
          access: { kind: 'project' },
          handler: () => Promise.resolve(replyOk(null)),
        })
      },
    ],
    [
      'outside a project',
      'POST /api/reports: not listed as a route without a gate',
      (app) => app.post('/api/reports', (c) => c.text('x')),
    ],
  ])('a new route %s fails the check', (_name, problem, more) => {
    expect(problemsOf(withMore(more))).toEqual([problem])
  })

  it('a declaration other than the one in the table fails the check', () => {
    const app = withMore((extra) => {
      projectRoute(extra, deps, {
        method: 'get',
        path: '/people',
        mode: 'read',
        access: { kind: 'project' },
        handler: () => Promise.resolve(replyOk(null)),
      })
    })
    expect(problemsOf(app)).toEqual([
      `GET ${PROJECT_ROUTE_PREFIX}/people: project, read, locks: false; ` +
        'the table says people manager, read, locks: false',
    ])
  })

  it('a route that is gone fails the check', () => {
    const missing = problemsOf(new Hono())
    expect(missing).toHaveLength(1 + Object.keys(INSIDE).length + Object.keys(OUTSIDE).length)
    expect(missing[0]).toBe('the middlewares are: none')
  })
})

type Person =
  | 'member without a role'
  | 'narrow member'
  | 'manager'
  | 'manager of the roles'
  | 'owner without a role'

/**
 * What the database says of each; the account list still calls everybody an owner, so that the check
 * before the scope of an installation lets them through to the gate.
 */
const PEOPLE: Readonly<Record<Person, FixtureOptions & { readonly level: string | null }>> = {
  'member without a role': { level: null, scope: { accountRole: null } },
  'narrow member': {
    level: null,
    scope: { accountRole: null, roleKeys: ['sample_worker'], partyId: PARTY },
  },
  manager: { level: 'manager', scope: { accountRole: null, roleKeys: ['sample_lead'] } },
  // To manage people is not to change the roles: that takes one role with all three rights (§12).
  'manager of the roles': {
    level: 'manager',
    scope: { accountRole: null, roleKeys: ['sample_admin'] },
  },
  'owner without a role': { level: 'owner', scope: { accountRole: 'owner', isMember: false } },
}

const ALLOWED: Readonly<Record<string, readonly Person[]>> = {
  project: [
    'member without a role',
    'narrow member',
    'manager',
    'manager of the roles',
    'owner without a role',
  ],
  account_owner: ['owner without a role'],
  'people manager': ['manager', 'manager of the roles', 'owner without a role'],
  'people owner': ['owner without a role'],
  'definition view': ['manager of the roles', 'owner without a role'],
  roles: ['manager of the roles', 'owner without a role'],
  view: ['narrow member', 'manager', 'manager of the roles', 'owner without a role'],
  'record read': ['narrow member', 'manager', 'manager of the roles', 'owner without a role'],
  'record export': ['owner without a role'],
  'record create': ['narrow member', 'manager', 'manager of the roles'],
  'record update': ['narrow member', 'manager', 'manager of the roles'],
  'record delete': ['manager', 'manager of the roles'],
  'record import': ['manager', 'manager of the roles'],
  // no gate: its handler refuses
  records: ['narrow member', 'manager', 'manager of the roles'],
  // nor here: whoever is told of nothing is given nothing, and is told that there is no such operation
  'records with people': [
    ...(['member without a role', 'narrow member', 'manager', 'manager of the roles'] as const),
    'owner without a role',
  ],
}

const SEARCH = 'POST /record-search'
/** They read, and are refused without the right to import: whoever may write here has it. */
const FOR_IMPORT = [
  'POST /records/:type/export/open',
  'POST /records/:type/import/compare',
  'POST /records/:type/import/opens',
  'GET /records/:type/import/mappings',
]
/** For whoever changes every record of the project the rules are for (decision 0030 §5). */
const RULING = ['GET /fills/:table', 'POST /fills/:table/apply']
/** An upload that is not there is not found, whoever asks: without a row nothing says which right it takes. */
const UPLOADS = /^(?:GET|POST) \/imports\/(?!.*\/parties$)/
/** The search is a route without a gate as well, but it reads: for everyone who reads a type of record. */
const mayAsk = (route: string, access: string, person: Person): boolean => {
  let asked = access
  if (route === SEARCH) asked = 'record read'
  if (FOR_IMPORT.includes(route)) asked = 'record import'
  if (RULING.includes(route)) asked = 'record delete'
  if (UPLOADS.test(route)) asked = 'records with people'
  return ALLOWED[asked]?.includes(person) === true
}

/** What a refusal says: a table the person does not have, or a type they do not read, does not exist. */
const refusalOf = (access: string, person: Person): readonly [number, string] =>
  access === 'view' || (access.startsWith('record') && person === 'member without a role')
    ? [404, 'not_found']
    : [403, 'forbidden']

/** The sample roles, of which the managers do everything with records and the narrow one does not delete them. */
const WRITERS: JsonObject = Object.fromEntries(
  Object.entries(SAMPLE_ROLES).map(([id, role]) => {
    const actions = [
      'read',
      'create',
      'update',
      ...(id === 'sample_worker' ? [] : ['delete', 'import']),
    ]
    const isWriter = id !== 'sample_client'
    const records = Object.fromEntries(
      [SAMPLE_TYPE, SAMPLE_RULES, SAMPLE_RULED].map((type) => [type, actions]),
    )
    return [id, isWriter ? { ...(role as JsonObject), records } : role]
  }),
)

const INSTALL = { id: INVITATION, packages: ['base'] }
const REVERT = { id: INVITATION, installId: PARTY }
const ROLE_CHANGE = {
  id: INVITATION,
  baseVersionId: VERSION,
  change: { kind: 'remove', role: 'sample_worker' },
  confirmed: null,
}
const UPLOADED = {
  ...{ person: USER.userId, type: SAMPLE_TYPE, importId: 'sample_import', mappingId: null },
  ...{ fileName: 'sample.xlsx', fileHash: 'a'.repeat(64), fileRows: 1 },
}
const MAPPED = {
  ...{ person: USER.userId, name: 'sample.xlsx', sheetName: null, headerHash: 'a'.repeat(64) },
  ...{ version: null },
  document: { form: 1, header_rows: 1, columns: [], values: [], answers: [], fixes: [] },
}
const NEW_RECORD = { id: INVITATION, values: { sample_no: '1' } }
const OPENING = { requestId: PARTY, person: USER.userId }
const ARRANGED = {
  person: USER.userId,
  arrangement: { hidden: ['sample_no'], order: [], open: [], dense: true },
}
const CLAIMED = 'pg_try_advisory_xact_lock'
const ROLE_REVERT = { id: INVITATION, patchId: PARTY, confirmed: null }
const COLUMN = {
  ...{ id: INVITATION, person: USER.userId, baseVersionId: VERSION, confirmed: false },
  column: { label: 'Paint', type: 'text', after: 'sample_no' },
}

const LAYOUT = {
  ...{ id: INVITATION, person: USER.userId, baseVersionId: VERSION, confirmed: false },
  ...{ order: ['sample_no'], hidden: [] },
}

const CARD_LAYOUT = {
  ...{ id: INVITATION, person: USER.userId, baseVersionId: VERSION, confirmed: false },
  ...{ tabs: [], hidden: [] },
}

const RENAME = { field: 'sample_no', label: 'Number', confirmed: false }

const ASKED = { id: INVITATION, person: USER.userId, baseVersionId: VERSION }
const ONE_COLUMN = {
  ...{ id: INVITATION, person: USER.userId, baseVersionId: VERSION },
  ...{ field: 'sample_no', confirmed: false },
}

/** A good request for each row and the first statement of its handler; null: it answers from the definition alone. */
const REQUESTS: Readonly<Record<string, readonly [object | undefined, string | null]>> = {
  'GET ': [undefined, 'from "project"'],
  'POST /install': [INSTALL, 'app_project_install_lock'],
  'POST /install/template': [
    { id: INSTALL.id, templateId: INSTALL.id },
    'app_project_install_lock',
  ],
  'POST /install/revert': [REVERT, 'app_project_install_lock'],
  'GET /people': [undefined, 'app_project_roles'],
  'GET /roles': [undefined, 'p.result_version_id = $2::uuid'],
  'GET /views/:viewId': [undefined, 'app_view_preference_read'],
  'POST /views/:viewId/arrangement': [ARRANGED, 'app_view_preference_write'],
  'GET /views/:viewId/design': [undefined, 'p.result_version_id = $2::uuid'],
  'GET /views/:viewId/columns/:field': [undefined, 'jsonb_to_record(r.data)'],
  'POST /views/:viewId/columns': [COLUMN, 'p.id = $2::uuid'],
  'GET /views/:viewId/new-columns': [undefined, 'from import_run i'],
  'POST /views/:viewId/columns/many': [
    { ...ASKED, columns: [{ label: 'Paint', type: 'text' }], open: [], confirmed: true },
    'p.id = $2::uuid',
  ],
  'POST /views/:viewId/columns/archive-many': [{ ...ASKED, fields: ['size'] }, 'p.id = $2::uuid'],
  'POST /views/:viewId/columns/rename': [
    { id: INVITATION, person: USER.userId, baseVersionId: VERSION, ...RENAME },
    'p.id = $2::uuid',
  ],
  'POST /views/:viewId/columns/archive': [ONE_COLUMN, 'p.id = $2::uuid'],
  'GET /views/:viewId/archived-columns': [undefined, "'archive_column'"],
  'POST /views/:viewId/columns/restore': [ONE_COLUMN, 'p.id = $2::uuid'],
  'POST /views/:viewId/columns/options': [
    { ...ONE_COLUMN, names: [], added: ['North'], closed: [], opened: [] },
    'p.id = $2::uuid',
  ],
  'POST /views/:viewId/columns/places': [
    { ...ONE_COLUMN, names: [{ place: 0, label: 'First' }], added: [], removesLast: false },
    'p.id = $2::uuid',
  ],
  'POST /views/:viewId/groups/:group/fields': [
    { ...COLUMN, column: { label: 'Paint', type: 'text' } },
    'p.id = $2::uuid',
  ],
  'POST /views/:viewId/layout': [LAYOUT, 'p.id = $2::uuid'],
  'POST /views/:viewId/columns/revert': [
    { id: PARTY, person: USER.userId, patchId: PARTY },
    'p.id = $2::uuid',
  ],
  'GET /cards/:type': [undefined, null],
  'GET /cards/:type/design': [undefined, 'p.result_version_id = $2::uuid'],
  'POST /cards/:type/layout': [CARD_LAYOUT, 'p.id = $2::uuid'],
  'POST /cards/:type/layout/revert': [
    { id: PARTY, person: USER.userId, patchId: PARTY },
    'p.id = $2::uuid',
  ],
  'GET /records/:type/texts': [undefined, 'from record r'],
  'POST /records/:type/texts/bind/check': [
    { path: 'sample_like', text: 'X-09', party: null, target: PARTY },
    'filter (where f.may)',
  ],
  'POST /records/:type/texts/bind': [
    {
      ...{ ...OPENING, path: 'sample_like', text: 'X-09', party: null },
      ...{ target: { id: PARTY, version: 1 }, items: [{ id: INVITATION, version: 1 }] },
    },
    CLAIMED,
  ],
  'POST /records/:type/proposals/list': [{ like: PARTY }, 'from record r'],
  // no field of the type waits for anybody
  'GET /records/:type/proposals/count': [undefined, null],
  // no field of the type waits for anybody
  'GET /records/:type/proposals/groups': [undefined, null],
  'POST /records/:type/proposals/accept': [{ ...OPENING, ids: [PARTY] }, CLAIMED],
  'POST /records/:type/proposals/reject': [
    { person: USER.userId, ids: [PARTY] },
    'from value_proposal v',
  ],
  'POST /records/:type/proposals/withdraw': [
    { person: USER.userId, ids: [PARTY] },
    'from value_proposal v',
  ],
  'GET /records/:type/:id': [undefined, 'from record r'],
  'GET /records/:type/:id/linked': [undefined, 'from record r'],
  'GET /records/:type/:id/history': [undefined, 'from record r'],
  'GET /operations': [undefined, 'with recursive near'],
  'POST /operations/:operationId/revert': [OPENING, CLAIMED],
  'GET /fills/:table': [undefined, 'r.type = any'],
  'POST /fills/:table/apply': [{ ...OPENING, seen: 'a'.repeat(64) }, 'r.type = any'],
  'POST /records/:type/query': [{}, 'from record r'],
  'POST /records/:type/count': [{}, 'from record r'],
  'POST /records/:type/export': [{}, 'from record r'],
  'POST /records/:type/export/rows': [
    { ids: ['9d2b6c1e-52f4-4a51-8a0c-6f7e1d2c3b4a'], columns: [] },
    'from record r',
  ],
  'POST /records/:type/export/open': [{ fileMark: '', marks: [''] }, null],
  'POST /records/:type/options': [{ field: 'sample_owner', for: 'filter' }, 'from party p'],
  'POST /records/:type/import/compare': [
    {
      ...{ importId: 'samples', runId: null, opens: [], standIn: {} },
      rows: [{ row: 1, as: null, cells: {} }],
    },
    "-> 'imports' ->",
  ],
  'POST /records/:type/import/opens': [{ importId: 'samples', opens: [] }, "-> 'imports' ->"],
  'GET /records/:type/import/mappings': [undefined, 'from import_mapping m'],
  'PUT /records/:type/import/mappings/:mappingId': [MAPPED, 'octet_length'],
  'POST /record-search': [{ text: '1' }, 'from record r'],
  'POST /records/:type/create': [{ ...OPENING, ...NEW_RECORD }, CLAIMED],
  'POST /records/:type/batch': [{ ...OPENING, items: [{ op: 'create', ...NEW_RECORD }] }, CLAIMED],
  'POST /records/:type/:id/update': [{ ...OPENING, version: 1, changes: {} }, CLAIMED],
  'POST /records/:type/:id/doubt': [
    { ...OPENING, version: 1, rule: '$ahead', path: 'weld_date', approved: true },
    CLAIMED,
  ],
  'POST /records/:type/:id/delete': [{ ...OPENING, version: 1 }, CLAIMED],
  'POST /records/:type/:id/restore': [OPENING, CLAIMED],
  'PUT /imports/:runId': [UPLOADED, 'from import_run i'],
  'POST /imports/:runId/parties': [
    { ...WRITES.addParty.body, person: USER.userId },
    'public.app_import_party_open(',
  ],
  'GET /imports/:runId': [undefined, 'from import_run i'],
  'POST /imports/:runId/stop': [{ person: USER.userId }, 'for no key update nowait'],
  'POST /imports/:runId/chunks/:part': [
    { person: USER.userId, planned: 0, rows: [], last: true },
    'for no key update nowait',
  ],
  'POST /imports/:runId/undo/check': [{ person: USER.userId, before: null }, 'from import_run i'],
  'POST /imports/:runId/undo': [{ person: USER.userId, part: 0 }, 'for no key update'],
  'POST /roles/change': [ROLE_CHANGE, `p.id = $2::uuid`],
  'POST /roles/revert': [{ ...ROLE_REVERT, id: PARTY }, `p.id = $2::uuid`],
  'GET /templates': [undefined, 'app_project_templates'],
  'POST /templates': [{ id: INVITATION, name: 'Örnek Şablon' }, 'app_template_draft'],
  ...Object.fromEntries(
    Object.values(WRITES).map(({ path, body, fn }) => [`POST ${path}`, [body, `public.${fn}(`]]),
  ),
}

const projectRow = {
  ...{ id: PARTY, account_id: PARTY, name: 'Proje Bir', code: null, timezone: 'UTC' },
  ...{ status: 'active', current_definition_id: VERSION, created_at: new Date(0), packages: null },
  ...{ installs: 0, install_id: null, install_created_at: null },
}

/** The question of the gate for a route of the kind `definition` or `roles`. */
const DOCUMENT = /^select document from definition_version/
const usedPatch = {
  ...{ id: PARTY, created_at: new Date(0), decided_by: PARTY, status: 'applied', impact: null },
  about_table: false,
  ...{ base_version_id: null, result_version_id: VERSION, reverts_patch_id: null },
}

const BIND_CHECK = 'POST /records/:type/texts/bind/check'
/** With a field in which a text may stand that fits no record. */
const withLink = (definition: JsonObject): JsonObject => {
  const types = structuredClone(definition['record_types']) as Record<string, { fields: object }>
  const type = types[SAMPLE_TYPE]
  const like = { type: 'link', label: { tr: 'Benzer', en: 'Like' }, to: SAMPLE_TYPE }
  if (type !== undefined) type.fields = { ...type.fields, sample_like: like }
  return { ...definition, record_types: types as unknown as JsonObject }
}

function fixtureOf(person: Person): PeopleFixture {
  const { level, ...options } = PEOPLE[person]
  return peopleFixture({
    ...options,
    answers: [
      { when: /app_project_people_level/, rows: [{ level }] },
      { when: /from "project"/, rows: [projectRow] },
      { when: /app_project_install_lock/, rows: [{ outcome: 'not_found' }] },
      {
        when: DOCUMENT,
        rows: [{ document: withLink(withRules(withTables(sampleDefinition(WRITERS)))) }],
      },
      { when: /select kind from party/, rows: [{ kind: 'subcontractor' }] },
      // The id was used by somebody else, so a role route answers at once.
      { when: /p\.id = \$2::uuid/, rows: [usedPatch] },
      { when: /from definition_patch p/, rows: [] },
      { when: /from project_member m/, rows: [] },
      { when: /from record r/, rows: [] },
      { when: /app_project_templates/, rows: [] },
      { when: /app_template_draft/, rows: [{ outcome: 'not_found' }] },
      { when: /app_view_preference_read/, rows: [{ data: {} }] },
      { when: /app_view_preference_write/, rows: [{ outcome: 'saved' }] },
      // the request came before, so a route that writes records answers at once
      { when: /pg_try_advisory_xact_lock/, rows: [{ taken: true, time_zone: 'UTC' }] },
      { when: /set_config\('jit'/, rows: [] },
      { when: /lock_timeout/, rows: [] },
      { when: /import_run/, rows: [] },
      { when: /value_proposal/, rows: [] },
      // taken in another project: neither written nor found
      { when: /octet_length/, rows: [{ fits: true }] },
      { when: /import_mapping/, rows: [] },
      { when: /array\['imports'/, rows: [] },
      { when: /with recursive near/, rows: [] },
      { when: /o\.request_id = /, rows: [{ id: PARTY, reverts: INVITATION, records: [] }] },
      ...Object.values(WRITES).map(({ fn }) => answering(fn, 'not_found')),
      answering('app_import_party_open', 'not_found'),
    ],
  })
}

describe('who gets through the gate', () => {
  const cases = Object.entries(INSIDE).flatMap(([route, { access }]) =>
    (Object.keys(PEOPLE) as Person[]).map(
      (person) => [route, person, mayAsk(route, access, person)] as const,
    ),
  )
  it('covers seventy-eight routes and five people', () => {
    expect(cases).toHaveLength(390)
    expect(Object.keys(REQUESTS).toSorted()).toEqual(Object.keys(INSIDE).toSorted())
  })

  it.each(cases)('%s, %s: %s', async (route, person, allowed) => {
    const [method = '', path = ''] = route.split(' ')
    const [body, first] = REQUESTS[route] ?? [undefined, 'no request']
    const f = fixtureOf(person)
    const address = path
      .replace(':viewId', SAMPLE_VIEW)
      .replace(':runId', INVITATION)
      .replace(':part', '1')
      .replace(':mappingId', INVITATION)
      .replace(':type', SAMPLE_TYPE)
      .replace(':table', SAMPLE_RULES)
      .replace(':id', INVITATION)
      .replace(':operationId', INVITATION)
      .replace(/\/(?:design|archived-columns|new-columns)$/, `$&?person=${USER.userId}`)
      .replace(/:field$/, `sample_no?person=${USER.userId}&baseVersionId=${VERSION}`)
    const res = await call(f.app, inProject(address), {
      method,
      cookie: COOKIE,
      ...(body === undefined ? {} : { body }),
    })
    if (route === BIND_CHECK && person === 'owner without a role') {
      // the gate lets in whoever reads; that they write the field nowhere the engine says
      expect(await res.json()).toMatchObject({ error: { code: 'field_read_only' } })
      return
    }
    const work = f.statements.filter((s) => first !== null && s.includes(first))
    if (allowed && first === null) {
      expect(res.status).toBe(200)
      return
    }
    if (allowed) {
      expect(res.status).not.toBe(403)
      expect(work).toHaveLength(1)
      return
    }
    // the search is about no type that could be said not to be there, and of the rules everybody hears the same
    const access =
      route === SEARCH || RULING.includes(route) ? 'search' : (INSIDE[route]?.access ?? '')
    const [status, code] = refusalOf(access, person)
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual(failure(code))
    expect(f.rollbacks()).toBe(1)
    // Nothing but the question of the gate itself ran.
    const asked = (s: string): boolean => s.includes('app_project_people_level') || DOCUMENT.test(s)
    expect(f.statements.filter((s) => !asked(s))).toEqual([])
    expect(f.statements.filter((s) => DOCUMENT.test(s)).length).toBeLessThanOrEqual(1)
  })

  it('answers a table that is not offered like one that does not exist', async () => {
    const ask = async (person: Person, view: string): Promise<readonly unknown[]> => {
      const f = fixtureOf(person)
      const res = await call(f.app, inProject(`/views/${view}`), { cookie: COOKIE })
      return [res.status, await res.text(), f.rollbacks()]
    }
    const none = await ask('manager', 'no_such_table')
    expect(none).toEqual([404, JSON.stringify(failure('not_found')), 1])
    expect(await ask('manager', UNLISTED_VIEW)).toEqual(none)
    expect(await ask('member without a role', SAMPLE_VIEW)).toEqual(none)
    expect(await ask('manager', 'constructor')).toEqual(none)
  })

  it('asks for the level once, before the function of a write', async () => {
    const f = fixtureOf('manager')
    await call(f.app, inProject('/parties'), { body: WRITES.addParty.body, cookie: COOKIE })
    expect(f.gate).toEqual([
      'select l.level from public.app_project_people_level($1, $2::uuid) as l(level)',
    ])
  })
})
