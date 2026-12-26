// The gate (decision 0014 §11) on trial routes of every kind: who gets through, what the handler is
// given, what is locked, and what a project without a definition or an archived one answers. The
// eleven real routes are in route-table.test.ts, the real database in gate.db.test.ts.
import { RECORD_ACTIONS, type RecordAction } from '@qualitek/engine'
import { describe, expect, it } from 'vitest'
import {
  ASKERS,
  gateFixture,
  RECORDS,
  type AskerName,
  type GateFixture,
  type GateOptions,
} from '../../test-support/gate-fixture.ts'
import { failure } from '../../test-support/installs.ts'
import { SAMPLE_TYPE, SAMPLE_VIEW, UNLISTED_VIEW } from '../../test-support/sample-definition.ts'
import { projectRoute, replyOk } from '../project-route.ts'
import type { ScopedAccess } from './route-access.ts'

const okBody = (): { ok: true; value: undefined } => ({ ok: true, value: undefined })

interface Trial {
  readonly f: GateFixture
  /** What each call of the handler was given after the four arguments every handler has. */
  readonly handled: readonly unknown[]
  readonly ask: () => Promise<Response>
}

function scoped(access: ScopedAccess, mode: 'read' | 'write', options: GateOptions = {}): Trial {
  const handled: unknown[] = []
  const f = gateFixture((app, deps) => {
    projectRoute(app, deps, {
      method: 'post',
      path: '/trial',
      mode,
      access,
      validate: okBody,
      handler: (_tx, _scope, _input, _before, asked) => {
        handled.push(asked)
        return Promise.resolve(replyOk(null))
      },
    })
  }, options)
  return { f, handled, ask: () => f.send('/trial', { body: {} }) }
}

function onRecord(
  action: RecordAction | 'records',
  mode: 'read' | 'write',
  options: GateOptions = {},
  type = SAMPLE_TYPE,
): Trial {
  const handled: unknown[] = []
  const handler = (work: object): Promise<ReturnType<typeof replyOk>> => {
    handled.push(work)
    return Promise.resolve(replyOk(null))
  }
  const f = gateFixture((app, deps) => {
    const shared = { method: 'post', path: '/trial', mode, validate: okBody, handler } as const
    if (action === 'records') projectRoute(app, deps, { ...shared, access: { kind: 'records' } })
    else {
      const access = { kind: 'record', action, type: () => type } as const
      projectRoute(app, deps, { ...shared, access })
    }
  }, options)
  return { f, handled, ask: () => f.send('/trial', { body: {} }) }
}

function onView(view: string, options: GateOptions = {}): Trial {
  const handled: unknown[] = []
  const f = gateFixture((app, deps) => {
    projectRoute(app, deps, {
      method: 'get',
      path: '/trial',
      mode: 'read',
      access: { kind: 'view', view: ({ params }) => params.view },
      params: () => ({ ok: true, value: { view } }),
      handler: (work) => {
        handled.push(work)
        return Promise.resolve(replyOk(null))
      },
    })
  }, options)
  return { f, handled, ask: () => f.send('/trial') }
}

const NAMES = Object.keys(ASKERS) as AskerName[]

describe('who gets through', () => {
  const only =
    (...allowed: AskerName[]) =>
    (name: AskerName): number =>
      allowed.includes(name) ? 200 : 403
  const owner = 'owner without a role'

  const SCOPED: readonly (readonly [
    string,
    ScopedAccess,
    'read' | 'write',
    (n: AskerName) => number,
  ])[] = [
    ['project', { kind: 'project' }, 'read', () => 200],
    ['account_owner', { kind: 'account_owner' }, 'write', only(owner)],
    ['people manager', { kind: 'people', level: 'manager' }, 'write', only('lead', 'admin', owner)],
    ['people owner', { kind: 'people', level: 'owner' }, 'write', only(owner)],
    // sample_lead manages people and does not see the definition: the two are not the same.
    [
      'definition view',
      { kind: 'definition', level: 'view' },
      'read',
      only('viewer', 'editor', 'admin', owner),
    ],
    [
      'definition edit',
      { kind: 'definition', level: 'edit' },
      'read',
      only('editor', 'admin', owner),
    ],
    ['roles', { kind: 'roles' }, 'write', only('admin', owner)],
  ]
  it.each(SCOPED.flatMap(([name, ...rest]) => NAMES.map((who) => [name, who, ...rest] as const)))(
    '%s: %s',
    async (_name, who, access, mode, expected) => {
      const { f, handled, ask } = scoped(access, mode, { asker: ASKERS[who] })
      const res = await ask()
      expect(res.status).toBe(expected(who))
      expect(handled).toHaveLength(res.status === 200 ? 1 : 0)
      expect(f.rollbacks()).toBe(res.status === 200 ? 0 : 1)
      if (res.status !== 200) expect(await res.json()).toEqual(failure('forbidden'))
    },
  )

  /** 404 for who does not see the type, 403 for who sees it and may not do this (§3). */
  const reads = (name: AskerName): number => (name === 'member without a role' ? 404 : 200)
  const opens = (name: AskerName): number =>
    name === 'only reads' || name === owner ? 403 : reads(name)
  const RECORD = [
    ['read', 'read', reads],
    ['create', 'write', opens],
    ['records', 'read', () => 200],
    ['records', 'write', () => 200],
  ] as const
  it.each(RECORD.flatMap((row) => NAMES.map((who) => [row[0], row[1], who, row[2]] as const)))(
    '%s (%s): %s',
    async (action, mode, who, expected) => {
      const { f, handled, ask } = onRecord(action, mode, { asker: ASKERS[who] })
      const res = await ask()
      expect(res.status).toBe(expected(who))
      expect(handled).toHaveLength(res.status === 200 ? 1 : 0)
      expect(f.rollbacks()).toBe(res.status === 200 ? 0 : 1)
      if (res.status === 200) return
      expect(await res.json()).toEqual(failure(res.status === 404 ? 'not_found' : 'forbidden'))
    },
  )

  it('a type that does not exist is the same answer as one the person does not see', async () => {
    const unseen = await onRecord('read', 'read', { asker: ASKERS['member without a role'] }).ask()
    const none = await onRecord('read', 'read', { asker: ASKERS.admin }, 'no_such_type').ask()
    expect([none.status, await none.text()]).toEqual([unseen.status, await unseen.text()])
    // A name every object has is no type either.
    expect((await onRecord('read', 'read', {}, 'constructor').ask()).status).toBe(404)
  })
})

describe('what the handler is given', () => {
  it.each(['lead', 'owner without a role'] as const)('people: the level (%s)', async (who) => {
    const { f, handled, ask } = scoped({ kind: 'people', level: 'manager' }, 'read', {
      asker: ASKERS[who],
    })
    await ask()
    expect(handled).toEqual([{ level: ASKERS[who].level, params: undefined }])
    expect(f.statements).toHaveLength(1)
  })

  it('project, definition and roles: the rights; account_owner: nothing, and nothing is read', async () => {
    for (const kind of ['project', 'roles'] as const) {
      const { handled, ask } = scoped({ kind }, 'read')
      await ask()
      expect(handled).toMatchObject([{ access: { definition: 'edit', manageRoles: true } }])
    }
    const { f, handled, ask } = scoped({ kind: 'account_owner' }, 'read', {
      asker: ASKERS['owner without a role'],
    })
    await ask()
    expect(handled).toEqual([{ params: undefined }])
    expect(f.statements).toEqual([])
  })

  it('record: the grant of the type and action, and the record functions', async () => {
    const { handled, ask } = onRecord('create', 'write')
    await ask()
    expect(handled).toMatchObject([
      { grant: { type: SAMPLE_TYPE, action: 'create' }, records: RECORDS },
    ])
  })

  it('records: no grant; the handler asks its access for each', async () => {
    const { handled, ask } = onRecord('records', 'write', { asker: ASKERS['only reads'] })
    await ask()
    const [work] = handled as [{ access: { record: (t: string, a: RecordAction) => unknown } }]
    expect(work).not.toHaveProperty('grant')
    expect(work.access.record(SAMPLE_TYPE, 'read')).not.toBeNull()
    expect(work.access.record(SAMPLE_TYPE, 'create')).toBeNull()
  })

  it('a record handler gets no transaction and no session hash, from beforeScope neither', async () => {
    for (const kind of ['record', 'records'] as const) {
      const seen: object[] = []
      const f = gateFixture((app, deps) => {
        const shared = {
          method: 'post',
          path: '/trial',
          mode: 'write',
          validate: okBody,
          beforeScope: (context: object) => {
            seen.push(context)
            return Promise.resolve({ ok: true, value: context } as const)
          },
          handler: (work: object) => {
            seen.push(work)
            return Promise.resolve(replyOk(null))
          },
        } as const
        if (kind === 'records') projectRoute(app, deps, { ...shared, access: { kind } })
        else {
          const access = { kind, action: 'create', type: () => SAMPLE_TYPE } as const
          projectRoute(app, deps, { ...shared, access })
        }
      })
      expect((await f.send('/trial', { body: {} })).status).toBe(200)
      const [context, work] = seen as [Record<string, unknown>, Record<string, unknown>]
      expect(Object.keys(context).toSorted()).toEqual(['input', 'projectId', 'userId'])
      expect(Object.keys(work).toSorted()).toEqual(
        [
          ...['access', 'before', 'input', 'params', 'records', 'scope'],
          ...(kind === 'record' ? ['grant'] : []),
        ].toSorted(),
      )
      const values = [...Object.values(context), ...Object.values(work)]
      expect(values.filter((value) => Buffer.isBuffer(value))).toEqual([])
    }
  })
})

describe('a table of the menu', () => {
  it.each(NAMES)('%s', async (who) => {
    const { f, handled, ask } = onView(SAMPLE_VIEW, { asker: ASKERS[who] })
    const res = await ask()
    const sees = who !== 'member without a role'
    expect(res.status).toBe(sees ? 200 : 404)
    expect(handled).toHaveLength(sees ? 1 : 0)
    expect(f.rollbacks()).toBe(sees ? 0 : 1)
  })

  it('says who may change it for everybody: whoever may change the roles, and in an active project', async () => {
    const designOf = async (who: AskerName, options: GateOptions = {}): Promise<unknown> => {
      const { handled, ask } = onView(SAMPLE_VIEW, { asker: ASKERS[who], ...options })
      await ask()
      const [work] = handled as [{ readonly view: { readonly design?: true } } | undefined]
      return work?.view.design
    }
    const told = await Promise.all(NAMES.map(async (who) => [who, await designOf(who)] as const))
    expect(told.flatMap(([who, design]) => (design === true ? [who] : [])).toSorted()).toEqual(
      ['admin', 'owner without a role'].toSorted(),
    )
    expect(await designOf('admin', { scope: { projectStatus: 'archived' } })).toBeUndefined()
  })

  it('that is in no menu, does not exist or has the name of something every object has', async () => {
    const answers = await Promise.all(
      [UNLISTED_VIEW, 'no_such_table', 'constructor', ''].map(async (view) => {
        const { handled, ask } = onView(view)
        const res = await ask()
        return [res.status, await res.text(), handled.length]
      }),
    )
    const nothing = [404, JSON.stringify(failure('not_found')), 0]
    expect(answers).toEqual([nothing, nothing, nothing, nothing])
  })

  it('hands on the table, its grant, the stamp and the own arrangement, and neither a transaction nor a hash', async () => {
    const { handled, ask, f } = onView(SAMPLE_VIEW)
    await ask()
    const [work] = handled as [Record<string, unknown>]
    expect(Object.keys(work).toSorted()).toEqual(
      ['access', 'form', 'grant', 'input', 'own', 'params', 'scope', 'stamp', 'view'].toSorted(),
    )
    expect(Object.keys(work['own'] as object).toSorted()).toEqual(['read', 'write'])
    expect(work).toMatchObject({
      view: { id: SAMPLE_VIEW, recordType: SAMPLE_TYPE },
      // it has none
      form: null,
      grant: { type: SAMPLE_TYPE, action: 'read' },
      stamp: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
    })
    // the definition, and the kind of the person's party
    expect(f.statements).toHaveLength(2)
    expect(f.scopes[0]).not.toHaveProperty('projectLock')
  })

  it('needs a definition, and is read in an archived project', async () => {
    const empty = { hasDefinition: false, definitionVersionId: null } as const
    const waiting = await onView(SAMPLE_VIEW, { scope: empty }).ask()
    expect([waiting.status, await waiting.json()]).toEqual([409, failure('setup_pending')])
    expect((await onView(SAMPLE_VIEW, { scope: { projectStatus: 'archived' } }).ask()).status).toBe(
      200,
    )
  })
})

describe('the lock follows from the kind (decision 0011 §4)', () => {
  it.each<[string, Trial, 'share' | undefined]>([
    ['record, writing', onRecord('create', 'write'), 'share'],
    ['records, writing', onRecord('records', 'write'), 'share'],
    ['record, reading', onRecord('read', 'read'), undefined],
    ['records, reading', onRecord('records', 'read'), undefined],
    ['account_owner', scoped({ kind: 'account_owner' }, 'write'), undefined],
    ['people', scoped({ kind: 'people', level: 'manager' }, 'write'), undefined],
    ['roles', scoped({ kind: 'roles' }, 'write'), undefined],
    ['project', scoped({ kind: 'project' }, 'read'), undefined],
    ['definition', scoped({ kind: 'definition', level: 'view' }, 'read'), undefined],
  ])('%s', async (_name, { f, ask }, lock) => {
    await ask()
    expect(f.scopes).toHaveLength(1)
    expect(f.scopes[0]?.projectLock).toBe(lock)
    if (lock === undefined) expect(f.scopes[0]).not.toHaveProperty('projectLock')
  })

  it.each(['create', 'records'] as const)(
    '%s: a scope that did not lock lets no write through',
    async (action) => {
      const { handled, ask } = onRecord(action, 'write', { forgetsLock: true })
      expect((await ask()).status).toBe(500)
      expect(handled).toEqual([])
    },
  )
})

describe('the state of the project', () => {
  const empty = { hasDefinition: false, definitionVersionId: null } as const
  const archived = { projectStatus: 'archived' } as const
  const RECORD_ROUTES = [
    ['read', 'read'],
    ['records', 'read'],
    ['create', 'write'],
    ['records', 'write'],
  ] as const

  it.each(RECORD_ROUTES)(
    '%s (%s) without a definition: 409 setup_pending',
    async (action, mode) => {
      for (const asker of Object.values(ASKERS)) {
        const { f, handled, ask } = onRecord(action, mode, { asker, scope: empty })
        const res = await ask()
        expect([res.status, await res.json()]).toEqual([409, failure('setup_pending')])
        expect(handled).toEqual([])
        expect(f.rollbacks()).toBe(1)
      }
    },
  )

  it.each<ScopedAccess>([
    { kind: 'definition', level: 'view' },
    { kind: 'definition', level: 'edit' },
    { kind: 'roles' },
  ])('$kind $level without a definition: 409 setup_pending', async (access) => {
    for (const asker of Object.values(ASKERS)) {
      const { handled, ask } = scoped(access, 'read', { asker, scope: empty })
      const res = await ask()
      expect([res.status, await res.json()]).toEqual([409, failure('setup_pending')])
      expect(handled).toEqual([])
    }
  })

  it('project, people and account_owner do not need a definition', async () => {
    const asker = ASKERS['owner without a role']
    const project = scoped({ kind: 'project' }, 'read', { asker, scope: empty })
    expect((await project.ask()).status).toBe(200)
    expect(project.handled).toEqual([{ access: null, params: undefined }])
    for (const access of [{ kind: 'people', level: 'owner' }, { kind: 'account_owner' }] as const) {
      expect((await scoped(access, 'write', { asker, scope: empty }).ask()).status).toBe(200)
    }
  })

  it.each(RECORD_ROUTES)('%s (%s) in an archived project: only reading', async (action, mode) => {
    const { handled, ask } = onRecord(action, mode, { scope: archived })
    const res = await ask()
    if (mode === 'read') {
      expect(res.status).toBe(200)
      return
    }
    expect([res.status, await res.json()]).toEqual([409, failure('project_archived')])
    expect(handled).toEqual([])
  })

  it('an archived project says so whoever writes and whatever the type', async () => {
    const answers = await Promise.all(
      [
        onRecord('create', 'write', { asker: ASKERS['member without a role'], scope: archived }),
        onRecord('create', 'write', { scope: archived }, 'no_such_type'),
        onRecord('create', 'write', { scope: { ...archived, ...empty } }),
      ].map(async ({ ask }) => (await ask()).json()),
    )
    for (const answer of answers) expect(answer).toEqual(failure('project_archived'))
  })
})

it('every record action has a grant of its own', async () => {
  for (const action of RECORD_ACTIONS) {
    const mode = action === 'read' || action === 'export' ? 'read' : 'write'
    const { ask } = onRecord(action, mode, { asker: ASKERS.admin })
    expect((await ask()).status, action).toBe(['read', 'create'].includes(action) ? 200 : 403)
  }
})
