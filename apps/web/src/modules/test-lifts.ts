import { act } from 'react'
import { vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1, type MenuFixture } from '../test/fixtures.ts'
import { flush, ok, user, type FakeApi, type Handler } from '../test/harness.tsx'

// Lifts of a few halls, and the server that has them: a table with cards beside it, as a part of the site (decision
// 0032). The program has never heard of either.

export const under = `/api/projects/${PROJECT_1}`
export const TABLE = at('m/lifts/lift_list')
export const [VIEW, ROWS, COUNT] = [
  `GET ${under}/views/lift_list`,
  `POST ${under}/records/lift/query`,
  `POST ${under}/records/lift/count`,
]
export const cardOf = (type: string): string => `GET ${under}/cards/${type}`
export const recordOf = (type: string, id: string): string => `GET ${under}/records/${type}/${id}`
export const historyOf = (id: string): string => `${recordOf('lift', id)}/history`

export const liftId = (n: number): string =>
  `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`
export const HALL = '22222222-2222-4222-8222-000000000001'
export const cardAddress = (type: string, id: string): string => `${TABLE}/r/${type}/${id}`

const MENU: MenuFixture = {
  disciplines: [{ id: 'tower', label: named('Kule') }],
  modules: [
    menuModule('lifts', 'Asansörler', 'tower', [
      { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
      { id: 'lift_plan', type: 'hologram', label: named('Asansör planı') },
    ]),
  ],
}
const field = (path: string, label: string, more: object = {}): object => ({
  ...{ path, label: named(label), type: 'text' },
  ...more,
})
const column = (path: string, name: string, more: object = {}): object => ({
  ...field(path, name, more),
  name: named(name),
})

interface Lift {
  version: number
  note: string | null
  secret: string
}
/** What the server has by now, and with which rights this person is asked. */
export interface LiftServer {
  readonly lifts: Lift[]
  stamp: string
  /** Of a field the card alone has: closed to them it is in no answer. */
  hasSecret: boolean
  /** By their number: neither in the list nor to be read. */
  readonly gone: Set<number>
  /** Answers with these rights, whatever they are by now. */
  readonly routes: Readonly<Record<string, Handler>>
}

export function liftServer(count = 5): LiftServer {
  const lifts = Array.from({ length: count }, (_, n) => ({
    ...{ version: 1, note: `not ${String(n)}`, secret: `gizli ${String(n)}` },
  }))
  const said = (data: object): Response | Promise<Response> =>
    ok({ ...data, stamp: server.stamp })(undefined)
  const missing = (): Response =>
    new Response(JSON.stringify({ success: false, data: null, error: { code: 'not_found' } }), {
      status: 404,
    })
  const listed = (n: number): object => {
    const { version, note } = lifts[n] ?? { version: 0, note: null }
    return {
      ...{ id: liftId(n), version, key: `A${String(n)}`, closed: [] },
      values: { lift_no: `A${String(n)}`, note },
    }
  }
  const found = (body: unknown): readonly number[] => {
    const { search = '' } = (body ?? {}) as { readonly search?: string }
    return lifts.flatMap((_, n) =>
      !server.gone.has(n) && `A${String(n)}`.includes(search) ? [n] : [],
    )
  }
  const layout = (type: string, label: string, fields: object[], tabs: object[]): Handler => {
    const general = { ...{ kind: 'facts', id: 'rest', label: null }, fields }
    return () =>
      said({
        ...{ type, label: named(label), header: { fields: [] }, lists: {}, person: user.id },
        tabs: [{ id: 'general', label: null, boxes: [general] }, ...tabs],
      })
  }
  const history = {
    ...{ id: 'history', label: null },
    boxes: [{ kind: 'history', id: 'history', label: null }],
  }
  const hall = { items: [{ link: 'l1', id: HALL, key: 'H1', label: 'H1' }], hasHidden: false }
  const inHall = { ...{ kind: 'linked', id: 'linked:lift.hall' }, label: named('Asansör') }
  const server: LiftServer = {
    ...{ lifts, stamp: 'first', hasSecret: true, gone: new Set() },
    routes: {
      [VIEW]: () =>
        said({
          ...{ id: 'lift_list', person: user.id, recordType: 'lift', edit: 'inline', bin: true },
          ...{ label: named('Asansör listesi'), lists: {}, filters: [], saved: [], sort: [] },
          ...{ waits: null, form: null, arrangement: AS_DEFINED, search: true },
          columns: [
            column('lift_no', 'Asansör no', { frozen: true, sort: true }),
            column('note', 'Not', { write: { field: 'note', required: false } }),
          ],
        }),
      [ROWS]: (body) =>
        said({
          rows: found(body).map((n) => ({
            ...listed(n),
            can: { delete: true, assign: true, writable: 0 },
          })),
          ...{ hasMore: false, writableSets: [['note']] },
        }),
      [COUNT]: (body) => said({ count: found(body).length }),
      [cardOf('lift')]: (body) =>
        layout(
          'lift',
          'Asansör',
          [
            field('note', 'Not'),
            field('hall', 'Hol', { type: 'link', opens: 'hall' }),
            ...(server.hasSecret ? [field('secret', 'Sır')] : []),
          ],
          [history],
        )(body),
      [cardOf('hall')]: layout(
        'hall',
        'Hol',
        [field('size', 'Boyut')],
        [
          {
            ...{ id: 'linked:lift.hall', label: named('Asansör') },
            boxes: [{ ...inHall, type: 'lift', field: 'hall' }],
          },
          history,
        ],
      ),
      [recordOf('hall', HALL)]: () =>
        said({
          ...{ id: HALL, version: 1, key: 'H1', closed: [], unmet: [] },
          values: { size: '40 m²' },
        }),
      [`${recordOf('hall', HALL)}/linked`]: () =>
        said({
          groups: [
            {
              ...{ type: 'lift', field: 'hall', label: named('Asansör'), columns: [], lists: {} },
              ...{ count: 2, hasMore: false },
              records: [0, 1].map((n) => ({
                ...{ id: liftId(n), key: `A${String(n)}`, values: {}, closed: [] },
              })),
            },
          ],
        }),
      ...Object.fromEntries(
        lifts.flatMap((lift, n): [string, Handler][] => [
          [
            recordOf('lift', liftId(n)),
            () =>
              server.gone.has(n)
                ? missing()
                : said({
                    ...{ ...listed(n), version: lift.version, unmet: [] },
                    values: {
                      ...{ note: lift.note, hall },
                      ...(server.hasSecret ? { secret: lift.secret } : {}),
                    },
                  }),
          ],
          [
            historyOf(liftId(n)),
            () =>
              server.gone.has(n)
                ? missing()
                : said({
                    operations: [
                      {
                        ...{ operationId: `op-${String(n)}`, kind: 'edit' },
                        at: '2026-12-25T11:32:00.000Z',
                        actor: { id: 'someone', name: 'Ada Örnek' },
                        changes: [
                          {
                            path: 'note',
                            old: `eski ${String(n)}`,
                            new: lift.note,
                            byEngine: false,
                          },
                        ],
                      },
                    ],
                    fields: [{ path: 'note', name: named('Not'), type: 'text' }],
                    ...{ lists: {}, next: null },
                  }),
          ],
          [
            `POST ${under}/records/lift/${liftId(n)}/update`,
            (body) => {
              const { changes } = body as { readonly changes: { readonly note?: string | null } }
              Object.assign(lift, changes)
              lift.version += 1
              const can = { delete: true, assign: true, writable: ['note'] }
              return said({
                operationId: `op-w${String(n)}`,
                warnings: [],
                record: { ...listed(n), can },
              })
            },
          ],
          [
            `POST ${under}/records/lift/${liftId(n)}/delete`,
            () => {
              server.gone.add(n)
              return said({ operationId: `op-d${String(n)}`, warnings: [], record: null })
            },
          ],
          [
            `POST ${under}/operations/op-d${String(n)}/revert`,
            () => {
              server.gone.delete(n)
              lift.version += 1
              const can = { delete: true, assign: true, writable: ['note'] }
              const record = { ...listed(n), can }
              return said({ operationId: `op-r${String(n)}`, reverted: 1, skipped: [], record })
            },
          ],
        ]),
      ),
    },
  }
  return server
}
export async function openLifts(
  server: LiftServer,
  path = TABLE,
  routes: Readonly<Record<string, Handler>> = {},
): Promise<FakeApi> {
  const api = await openShell(withMenu(MENU), { path, routes: { ...server.routes, ...routes } })
  await settle()
  return api
}
/** What is loaded on its own has come, and is drawn. */
export async function settle(): Promise<void> {
  await act(() => vi.dynamicImportSettled())
  await flush()
  await flush()
}
