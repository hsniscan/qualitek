// Trial routes of every kind on a scripted database, for the tests of the gate (decision 0014 §11):
// the real projectRoute, gate and access reader; only the scope and its answers are written here.
import { randomUUID } from 'node:crypto'
import type { ProjectScope, ScopeRequest } from '@qualitek/db/query'
import { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import { cookieSettings } from '../auth/session-token.ts'
import { createAccessReader } from '../projects/access/access-reader.ts'
import { createChangeSlots, type ChangeSlots } from '../projects/change-slots.ts'
import type { RecordRouteDeps, ScopeRunner } from '../projects/project-route.ts'
import {
  call,
  captureLogger,
  scriptedStore,
  someUser,
  TEST_ORIGIN,
  testApp,
  type Call,
} from './fakes.ts'
import { ROLES_WITH_EDITOR, sampleDefinition, withTables } from './sample-definition.ts'
import { scriptedDb } from './scripted-db.ts'

const [PROJECT, ACCOUNT, PARTY, VERSION] = [
  '0190a000-0000-7000-8000-0000000000b1',
  '0190a000-0000-7000-8000-0000000000a1',
  '0190a000-0000-7000-8000-0000000000c1',
  '0190a000-0000-7000-8000-0000000000d1',
]
const USER = someUser({ userId: randomUUID() })
const COOKIE = `qk_session=${'A'.repeat(43)}`

/** Who is asking: the part of the scope that differs and the database's people level. */
export interface Asker {
  readonly level: 'owner' | 'manager' | null
  readonly scope: Partial<ProjectScope>
}

const member = (roleKeys: readonly string[], level: Asker['level'] = null): Asker => ({
  level,
  scope: { roleKeys, partyId: PARTY },
})

export const ASKERS = {
  'member without a role': member([]),
  narrow: member(['sample_worker']),
  'only reads': member(['sample_client']),
  viewer: member(['sample_viewer']),
  editor: member(['sample_editor']),
  lead: member(['sample_lead'], 'manager'),
  admin: member(['sample_admin'], 'manager'),
  'owner without a role': { level: 'owner', scope: { accountRole: 'owner', isMember: false } },
} as const satisfies Readonly<Record<string, Asker>>
export type AskerName = keyof typeof ASKERS

/** Stands in for the record functions: a trial handler only shows that it was given them. */
export const RECORDS = { trial: 'records' } as const
export type TrialRecords = typeof RECORDS

export interface GateFixture {
  /** Sends to a path below the project. */
  readonly send: (path: string, over?: Call) => Promise<Response>
  readonly scopes: readonly ScopeRequest[]
  readonly statements: readonly string[]
  readonly rollbacks: () => number
  readonly logText: () => string
}

export interface GateOptions {
  readonly asker?: Asker
  readonly scope?: Partial<ProjectScope>
  /** A runner that forgets the lock it was asked for. */
  readonly forgetsLock?: boolean
  readonly changes?: ChangeSlots
}

export function gateFixture(
  register: (app: Hono<AuthEnv>, deps: RecordRouteDeps<TrialRecords>) => void,
  options: GateOptions = {},
): GateFixture {
  const { asker = ASKERS.admin, scope: over = {}, forgetsLock = false } = options
  const { changes = createChangeSlots() } = options
  const { tx, statements } = scriptedDb([
    { when: /app_project_people_level/, rows: [{ level: asker.level }] },
    {
      when: /^select document from definition_version/,
      rows: [{ document: withTables(sampleDefinition(ROLES_WITH_EDITOR)) }],
    },
    { when: /select kind from party/, rows: [{ kind: 'subcontractor' }] },
  ])
  const scope: ProjectScope = {
    userId: USER.userId,
    accountId: ACCOUNT,
    projectId: PROJECT,
    accountRole: null,
    isMember: true,
    roleKeys: [],
    partyId: null,
    projectStatus: 'active',
    hasDefinition: true,
    definitionVersionId: VERSION,
    ...asker.scope,
    ...over,
  }
  const scopes: ScopeRequest[] = []
  let rollbacks = 0
  const runScope: ScopeRunner = async (request, fn) => {
    scopes.push(request)
    const locks = request.projectLock === 'share' && !forgetsLock
    const locked = locks ? { locked: { definitionVersionId: scope.definitionVersionId } } : {}
    try {
      return { value: await fn(tx, { ...scope, ...locked }) }
    } catch (error) {
      rollbacks += 1
      throw error
    }
  }
  const log = captureLogger()
  const sessions = scriptedStore({ sessionUser: () => Promise.resolve(USER) })
  const extra = new Hono<AuthEnv>()
  register(extra, {
    sessions,
    cookie: cookieSettings(TEST_ORIGIN),
    runScope,
    changes,
    reader: createAccessReader({ logger: log.logger }),
    records: () => RECORDS,
  })
  const app = testApp({ store: sessions, logger: log.logger })
  app.route('/', extra)
  return {
    send: (path, sent = {}) =>
      call(app, `/api/projects/${PROJECT}${path}`, { cookie: COOKIE, ...sent }),
    scopes,
    statements,
    rollbacks: () => rollbacks,
    logText: log.text,
  }
}
