// Registering a route (decision 0014 §11): a declaration that is missing or impossible does not
// compile, and stops the server from starting when the type was forced. And the parameters of the
// address, which are checked before anything is opened.
import type { RecordGrant } from '@qualitek/engine'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { AuthEnv } from '../../auth/routes.ts'
import {
  gateFixture,
  type GateFixture,
  type TrialRecords,
} from '../../test-support/gate-fixture.ts'
import { failure } from '../../test-support/installs.ts'
import { SAMPLE_TYPE } from '../../test-support/sample-definition.ts'
import {
  projectRoute,
  replyOk,
  type BeforeScope,
  type ProjectRouteDeps,
  type RecordRouteDeps,
  type RecordsRouteSpec,
  type Validated,
} from '../project-route.ts'
import type { RawParams } from '../route-params.ts'

type Deps = RecordRouteDeps<TrialRecords>

const never = (): Promise<never> => Promise.reject(new Error('never'))
const okBody = (): { ok: true; value: undefined } => ({ ok: true, value: undefined })
const read = { method: 'get', path: '/trial', mode: 'read', handler: never } as const
const write = { ...read, method: 'post', mode: 'write', validate: okBody } as const

/** Registers a route as untyped code would; gives the error, or null when it was accepted. */
function registering(
  spec: object,
  without: Partial<Record<keyof Deps, undefined>> = {},
): string | null {
  let error: string | null = null
  gateFixture((app, deps) => {
    try {
      projectRoute(app, { ...deps, ...without } as Deps, spec as never)
    } catch (thrown) {
      error = (thrown as Error).message
    }
  })
  return error
}

describe('a declaration that cannot be', () => {
  const type = (): string => SAMPLE_TYPE
  it.each<[string, object, string]>([
    ['none', read, 'who may call it'],
    ['undefined', { ...read, access: undefined }, 'who may call it'],
    ['null', { ...read, access: null }, 'who may call it'],
    ['a word', { ...read, access: 'project' }, 'who may call it'],
    ['an unknown kind', { ...read, access: { kind: 'anyone' } }, 'who may call it'],
    ['a name every object has', { ...read, access: { kind: 'toString' } }, 'who may call it'],
    ['project, writing', { ...write, access: { kind: 'project' } }, 'everyone in the project'],
    [
      'definition, writing',
      { ...write, access: { kind: 'definition', level: 'edit' } },
      'not of the kind definition',
    ],
    [
      'project, in a mode that is neither',
      { ...write, mode: undefined, access: { kind: 'project' } },
      'everyone in the project',
    ],
    ['people without a level', { ...read, access: { kind: 'people' } }, 'people level'],
    [
      'an unknown people level',
      { ...read, access: { kind: 'people', level: 'all' } },
      'people level',
    ],
    [
      'an unknown definition level',
      { ...read, access: { kind: 'definition', level: 'none' } },
      'definition level',
    ],
    [
      'an unknown action',
      { ...read, access: { kind: 'record', action: 'see', type } },
      'record action',
    ],
    [
      'no way to the type',
      { ...read, access: { kind: 'record', action: 'read' } },
      'how its type is found',
    ],
    [
      'read, writing',
      { ...write, access: { kind: 'record', action: 'read', type } },
      'reads with the action read',
    ],
    ['no way to the view', { ...read, access: { kind: 'view' } }, 'how its view is found'],
    [
      'a view, writing',
      { ...write, access: { kind: 'view', view: () => 'sample_table' } },
      'a view route only reads',
    ],
    [
      'create, reading',
      { ...read, access: { kind: 'record', action: 'create', type } },
      'reads with the action read',
    ],
  ])('%s: refused when it is registered', (_name, spec, message) => {
    const error = registering(spec)
    expect(error).toMatch(/^projectRoute: /)
    expect(error).toContain(message)
  })

  it('a record route without the record functions', () => {
    const access = { kind: 'record', action: 'read', type }
    for (const spec of [
      { ...read, access },
      { ...read, access: { kind: 'records' } },
    ]) {
      expect(registering(spec, { records: undefined })).toContain('needs the record functions')
      expect(registering(spec)).toBeNull()
    }
  })

  it('a path with parameters and no check of them', () => {
    const spec = { ...read, access: { kind: 'project' }, path: '/things/:thingId' }
    expect(registering(spec)).toContain('needs params')
    expect(registering({ ...spec, params: okBody })).toBeNull()
  })

  it('an export may read or write', () => {
    const access = { kind: 'record', action: 'export', type }
    expect([registering({ ...read, access }), registering({ ...write, access })]).toEqual([
      null,
      null,
    ])
  })
})

describe('a declaration that does not compile', () => {
  // Checked by tsc (pnpm typecheck): an unused @ts-expect-error is an error there. Never called.
  const app = new Hono<AuthEnv>()
  const shapes = (deps: ProjectRouteDeps, records: Deps): void => {
    // @ts-expect-error -- every route says who may call it
    projectRoute(app, deps, read)
    // @ts-expect-error -- not a kind
    projectRoute(app, deps, { ...read, access: { kind: 'anyone' } })
    // @ts-expect-error -- a level is needed
    projectRoute(app, deps, { ...read, access: { kind: 'people' } })
    // @ts-expect-error -- a record route needs the record functions
    projectRoute(app, deps, { ...read, access: { kind: 'records' } })
    projectRoute(app, records, {
      ...read,
      access: { kind: 'record', action: 'read', type: () => SAMPLE_TYPE },
      handler: (work) => {
        const grant: RecordGrant<'read'> = work.grant
        // @ts-expect-error -- the grant is for the action the route declares
        const other: RecordGrant<'update'> = work.grant
        // @ts-expect-error -- no transaction
        const transaction: keyof typeof work = 'tx'
        return Promise.resolve(replyOk([grant, other, transaction]))
      },
    })
    projectRoute(app, records, {
      ...read,
      access: { kind: 'records' },
      // @ts-expect-error -- no session hash before a record route
      beforeScope: ({ tokenHash }) => Promise.resolve({ ok: true, value: tokenHash as Buffer }),
      // @ts-expect-error -- no grant: the handler asks for each
      handler: (work) => Promise.resolve(replyOk(work.grant)),
    })
    projectRoute(app, deps, {
      ...read,
      access: { kind: 'view', view: ({ params }) => params.id },
      params: () => ({ ok: true, value: { id: 'sample_table' } }),
      handler: (work) => {
        const grant: RecordGrant<'read'> = work.grant
        // @ts-expect-error -- no transaction
        const transaction: keyof typeof work = 'tx'
        return Promise.resolve(replyOk([grant, work.view.columns, work.stamp, transaction]))
      },
    })
    // @ts-expect-error -- parameters of a type, and nothing that checks them
    projectRoute<undefined, undefined, { x: string }>(app, deps, {
      ...read,
      access: { kind: 'project' },
    })
    const promised: RecordsRouteSpec<TrialRecords, undefined, undefined, { x: string }> = {
      ...read,
      access: { kind: 'records' },
    }
    // @ts-expect-error -- the same for a record route
    projectRoute(app, records, promised)
    projectRoute<undefined, undefined, { x: string }>(app, deps, {
      ...read,
      access: { kind: 'project' },
      params: () => ({ ok: true, value: { x: 'x' } }),
    })
    const withHash: BeforeScope<undefined, Buffer> = ({ tokenHash }) =>
      Promise.resolve({ ok: true, value: tokenHash })
    projectRoute<undefined, Buffer>(app, deps, {
      ...read,
      access: { kind: 'project' },
      beforeScope: withHash,
    })
  }
  it('is written down above', () => {
    expect(shapes).toBeTypeOf('function')
  })
})

describe('the parameters of the address', () => {
  interface Page {
    readonly thing: string
    readonly page: number
  }
  const seen: { raw: RawParams[]; before: object[]; types: object[]; handled: object[] } = {
    raw: [],
    before: [],
    types: [],
    handled: [],
  }
  const params = (raw: RawParams): Validated<Page> => {
    seen.raw.push(raw)
    const page = Number(raw.query['page']?.[0] ?? '1')
    return Number.isInteger(page)
      ? { ok: true, value: { thing: raw.path['thingId'] ?? '', page } }
      : { ok: false, fields: [{ field: 'page', rule: 'invalid' }] }
  }
  function things(): GateFixture {
    for (const list of Object.values(seen)) list.length = 0
    return gateFixture((app, deps) => {
      projectRoute(app, deps, {
        method: 'post',
        path: '/things/:thingId',
        mode: 'read',
        params,
        validate: (body) => ({ ok: true, value: body }),
        access: {
          kind: 'record',
          action: 'read',
          type: (request) => {
            seen.types.push(request)
            return request.params.thing
          },
        },
        beforeScope: (context) => {
          seen.before.push(context)
          return Promise.resolve({ ok: true, value: null })
        },
        handler: (work) => {
          seen.handled.push(work.params)
          return Promise.resolve(replyOk(null))
        },
      })
    })
  }

  it('are handed on as checked: to beforeScope, to the type and to the handler', async () => {
    const f = things()
    const res = await f.send(`/things/${SAMPLE_TYPE}?page=2&page=3&sort=a%20b`, { body: { n: 1 } })
    expect(res.status).toBe(200)
    // The project id is not among them: it was checked before, and the scope has it.
    expect(seen.raw.map(({ path, query }) => ({ path: { ...path }, query: { ...query } }))).toEqual(
      [{ path: { thingId: SAMPLE_TYPE }, query: { page: ['2', '3'], sort: ['a b'] } }],
    )
    const checked = { thing: SAMPLE_TYPE, page: 2 }
    expect(seen.before).toMatchObject([{ params: checked, input: { n: 1 } }])
    expect(seen.types).toEqual([{ params: checked, input: { n: 1 } }])
    expect(seen.handled).toEqual([checked])
  })

  it('refused: 400 with the fields, before the body, beforeScope and the scope', async () => {
    const f = things()
    const res = await f.send(`/things/${SAMPLE_TYPE}?page=iki`, { body: '{"n":' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual(
      failure('validation_failed', { fields: [{ field: 'page', rule: 'invalid' }] }),
    )
    expect(f.scopes).toEqual([])
    expect([...seen.before, ...seen.handled]).toEqual([])
  })

  it('only an ok that is exactly true opens the scope', async () => {
    const f = gateFixture((app, deps) => {
      projectRoute(app, deps, {
        ...read,
        access: { kind: 'project' },
        params: () => ({ ok: 1, fields: [] }) as never,
      })
    })
    expect((await f.send('/trial')).status).toBe(400)
    expect(f.scopes).toEqual([])
  })

  it('a name every object has is there only when it was sent', async () => {
    const f = things()
    await f.send(`/things/${SAMPLE_TYPE}`, { body: {} })
    expect(seen.raw[0]?.query['constructor']).toBeUndefined()
    expect(seen.raw[0]?.path['constructor']).toBeUndefined()
  })
})
