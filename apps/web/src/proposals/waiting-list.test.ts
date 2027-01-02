import { expect, it } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { Proposal, ProposalsAsked } from '../api/proposals-schema.ts'
import { ALL } from './proposals.ts'
import { groupOf, namesFor, SOUTH, STAMP, waits } from './test-proposals.ts'
import { createWaitingList, type WaitingList } from './waiting-list.ts'

// What waits for a yes, read a page at a time (decision 0034 §7).

interface World {
  readonly list: WaitingList
  readonly asked: ProposalsAsked[]
  /** `besides`: only what is asked of the records of a page. */
  readonly broken: { is: boolean; besides: boolean; gone: string | null; stamp: string }
  readonly groups: Record<string, readonly Proposal[]>
}
/** `page`: as many as the server gives at once. */
function world(of: Readonly<Record<string, readonly Proposal[]>>, page = 200): World {
  const groups = { ...of }
  const asked: ProposalsAsked[] = []
  const broken: World['broken'] = { is: false, besides: false, gone: null, stamp: STAMP }
  const said = <T extends object>(data: T): Promise<ApiResult<T & { readonly stamp: string }>> =>
    Promise.resolve(
      broken.is
        ? { ok: false, error: { code: 'network_error', fields: [], retryAfterSeconds: null } }
        : { ok: true, data: { ...data, stamp: broken.stamp } },
    )
  const list = createWaitingList({
    ...{ projectId: 'p', type: 't', stamp: STAMP },
    client: {
      groups: () =>
        said({
          groups: Object.entries(groups).map(([like, rows]) => groupOf(like, rows)),
          ...namesFor(Object.values(groups).flat()),
        }),
      list: (_project, _type, one) => {
        asked.push(one)
        const { like, recordIds, path, after } = one
        const failed = (code: 'network_error' | 'not_found'): Promise<ApiResult<never>> =>
          Promise.resolve({
            ...{ ok: false as const, error: { code, fields: [], retryAfterSeconds: null } },
          })
        if (broken.besides && recordIds !== undefined) return failed('network_error')
        if (after !== undefined && after === broken.gone) return failed('not_found')
        const all = (like === undefined ? Object.values(groups).flat() : (groups[like] ?? []))
          .filter(({ recordId }) => recordIds?.includes(recordId) ?? true)
          .filter((each) => path === undefined || each.path === path)
        const from = after === undefined ? 0 : all.findIndex(({ id }) => id === after) + 1
        const rows = all.slice(from, from + page)
        return said({ proposals: rows, hasMore: all.length > from + page, ...namesFor(rows) })
      },
    },
    ask: (send, isWanted) => (isWanted() ? send() : Promise.resolve(null)),
  })
  return { list, asked, broken, groups }
}
const many = (name: string, count: number, more: Partial<Proposal> = {}): readonly Proposal[] =>
  Array.from({ length: count }, (_, n) =>
    waits(`${name}${String(n)}`, `${name}r${String(n)}`, more),
  )
const shown = ({ list }: World): readonly [string, number][] =>
  [...list.state().rows].map(([like, rows]) => [like, rows.length])

it('reads one company after the other until there is enough, and goes on when it is asked', async () => {
  const all = world({ a: many('a', 90), b: many('b', 90), c: many('c', 3) })
  await all.list.read(ALL)
  expect(shown(all)).toEqual([
    ['a', 90],
    ['b', 90],
  ])
  expect(all.list.state()).toMatchObject({ isReading: false, hasMore: true })
  await all.list.more()
  expect(shown(all).at(-1)).toEqual(['c', 3])
  expect(all.list.state().hasMore).toBe(false)
})

it('goes on in a long list behind the last it has', async () => {
  const all = world({ a: many('a', 250) }, 100)
  await all.list.read(ALL)
  await all.list.more()
  await all.list.more()
  expect(shown(all)).toEqual([['a', 250]])
  expect(all.asked.map(({ after }) => after)).toEqual([undefined, 'a99', 'a199'])
  expect(
    new Set(
      all.list
        .state()
        .rows.get('a')
        ?.map(({ id }) => id),
    ).size,
  ).toBe(250)
})

it('knows of the other value for a place before that company is read', async () => {
  const a = many('a', 120)
  const other = waits('b0', 'ar7', { party: SOUTH, value: 'başka' })
  const all = world({ a, b: [other] })
  await all.list.read(ALL)
  expect(shown(all)).toEqual([['a', 120]])
  expect([...all.list.state().spots.values()].map((one) => one.map(({ id }) => id))).toEqual([
    ['a7', 'b0'],
  ])
})

it('asks for the field of the filter, and looks at the other companies all the same', async () => {
  const all = world({
    a: [waits('a1', 'r1'), waits('a2', 'r1', { path: 'day' })],
    b: [waits('b1', 'r1', { party: SOUTH })],
  })
  await all.list.read({ party: 'north', path: 'note' })
  expect(shown(all)).toEqual([['a', 1]])
  expect(all.asked[0]).toEqual({ side: 'decide', status: 'open', like: 'a', path: 'note' })
  expect(all.list.state().spots.size).toBe(1)
})

it('says that it could not be read, keeps what is there, and goes on where it was', async () => {
  const all = world({ a: many('a', 150) }, 100)
  await all.list.read(ALL)
  all.broken.is = true
  await all.list.more()
  expect(all.list.state()).toMatchObject({ failed: 'network_error', isReading: false })
  expect(shown(all)).toEqual([['a', 100]])
  all.broken.is = false
  await all.list.more()
  expect(shown(all)).toEqual([['a', 150]])
  expect(all.list.state().failed).toBeNull()
})

it('shows nothing that was read with other rights', async () => {
  const all = world({ a: many('a', 3) })
  all.broken.stamp = 'second'
  await all.list.read(ALL)
  expect(all.list.state()).toMatchObject({ failed: 'outdated', groups: null })
  expect(shown(all)).toEqual([])
})

it('drops what is on its way once another filter is chosen', async () => {
  const all = world({ a: many('a', 3), b: many('b', 2, { party: SOUTH }) })
  const first = all.list.read(ALL)
  await Promise.all([first, all.list.read({ party: SOUTH.id, path: null })])
  expect(shown(all)).toEqual([['b', 2]])
})

it('nothing is known to be alone while the others could not be asked, and they are asked first of all then', async () => {
  const all = world({
    a: many('a', 200),
    b: [waits('b0', 'ar7', { party: SOUTH, value: 'başka' })],
  })
  all.broken.besides = true
  await all.list.read(ALL)
  expect(all.list.state()).toMatchObject({ failed: 'network_error', isUnsure: true })
  await all.list.more()
  expect(all.list.state()).toMatchObject({ failed: 'network_error', isUnsure: true })
  all.broken.besides = false
  const before = all.asked.length
  await all.list.more()
  expect(all.asked[before]?.recordIds).toHaveLength(200)
  expect(all.list.state()).toMatchObject({ failed: null, isUnsure: false })
  expect(all.list.state().spots.size).toBe(1)
  expect(shown(all)).toEqual([
    ['a', 200],
    ['b', 1],
  ])
})

it('reads from the beginning once the one it was to go on from is gone, and not for ever', async () => {
  const all = world({ a: many('a', 250) }, 100)
  await all.list.read(ALL)
  all.broken.gone = 'a99'
  all.groups['a'] = all.groups['a']?.filter(({ id }) => id !== 'a99') ?? []
  await all.list.more()
  expect(all.list.state()).toMatchObject({ failed: null, hasMore: true })
  expect(all.list.state().rows.get('a')?.at(-1)?.id).toBe('a100')
  await all.list.more()
  await all.list.more()
  expect(shown(all)).toEqual([['a', 249]])
  // one that is never there to go on from is said, and does not go round and round
  const odd = world({ a: many('a', 90) }, 40)
  odd.broken.gone = 'a39'
  await odd.list.read(ALL)
  expect(odd.list.state()).toMatchObject({ failed: 'not_found', isReading: false })
  expect(odd.asked).toHaveLength(4)
})

it('knows what each place is called, also where the table has no column for it', async () => {
  const all = world({ a: [waits('a1', 'r1', { path: 'rt.result', value: 'acc' })] })
  await all.list.read(ALL)
  const { names } = all.list.state()
  expect(Object.keys(names.fields)).toEqual(['rt.result'])
  expect(names.lists['results']).toHaveLength(2)
})
