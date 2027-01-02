import type { ApiResult } from '../../src/api/contract.ts'
import type { ReadRecord, RecordsClient, WroteRecord } from '../../src/api/records-client.ts'
import type { CellContext } from '../../src/grid/cell-value.ts'
import type { GridView, RowWrites } from '../../src/grid/types.ts'
import { spotOf } from '../../src/grid/write/cell-writes.ts'
import type { CellWrites } from '../../src/grid/write/cell-writes.ts'
import { writeKit } from '../../src/grid/write/kit.ts'
import { createRowTap } from '../../src/modules/row-tap.ts'
import { keep, rowNamed } from './data.ts'

// A made-up server that keeps what is typed on the trial page (page.tsx), and the queue in front of it.

const TAKES_MS = 60
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

type Values = Readonly<Record<string, unknown>>
const linkTo = (id: string, slot?: number): object => ({
  ...{ link: `to ${id}`, id, key: id, label: id, values: {} },
  ...(slot === undefined ? {} : { slot }),
})
/** The records a cell points to; undefined: it is none that does. */
function linksAfter(old: unknown, next: object): object | undefined {
  const { items = [] } = (old ?? {}) as { readonly items?: readonly { readonly slot?: number }[] }
  if ('id' in next) return { items: [linkTo(String(next.id))], hasHidden: false }
  if (!('set' in next)) return undefined
  const set = next.set as readonly { readonly slot: number; readonly id: string | null }[]
  const left = items.filter(({ slot }) => !set.some((one) => one.slot === slot))
  const come = set.flatMap(({ slot, id }) => (id === null ? [] : [linkTo(id, slot)]))
  return { items: [...left, ...come], hasHidden: false, hiddenSlots: [] }
}
/** Groups are written item by item; everything else as a whole. */
const merged = (before: Values, changes: Values): Values =>
  Object.fromEntries(
    [...new Set([...Object.keys(before), ...Object.keys(changes)])].map((name) => {
      const [old, next] = [before[name], changes[name]]
      if (next === undefined) return [name, old]
      const isGroup = typeof next === 'object' && next !== null && !Array.isArray(next)
      if (!isGroup) return [name, next]
      return [name, linksAfter(old, next) ?? merged((old ?? {}) as Values, next as Values)]
    }),
  )

/** Every record it is asked for is there, and has the text for its number. */
const NAMES: Pick<RecordsClient, 'resolve' | 'options'> = {
  resolve: async (_project, _type, { resolve }) => {
    await wait(TAKES_MS)
    const resolved = resolve.map(({ text }) =>
      text.includes('missing') ? { missing: true as const } : { id: text },
    )
    return { ok: true, data: { resolved, stamp: '' } }
  },
  options: async (_project, _type, asked) => {
    await wait(TAKES_MS)
    const text = 'search' in asked ? asked.search : ''
    const options = Array.from({ length: 50 }, (_, n) => ({
      id: `${text}${String(n)}`,
      label: `${text === '' ? 'K-' : text}${String(n).padStart(2, '0')}`,
    }))
    return { ok: true, data: { options, hasMore: true, stamp: '' } }
  },
}

export function trialWrites(
  view: GridView,
  context: CellContext,
): { readonly cells: CellWrites; readonly rows: RowWrites } {
  const answer = (id: string): ApiResult<WroteRecord> => ({
    ok: true,
    data: { operationId: 'made-up', record: rowNamed(id) as unknown as ReadRecord, warnings: [] },
  })
  const refusal = (code: 'validation_failed' | 'version_conflict', id: string): never =>
    ({
      ok: false,
      error: {
        ...{ code, fields: [], retryAfterSeconds: null },
        recordRefusal:
          code === 'version_conflict'
            ? { now: rowNamed(id) }
            : { fields: [{ path: '', code: 'pattern' }] },
      },
    }) as never
  const stores = writeKit.writeStoresOf(
    {
      createRecord: () => Promise.reject(new Error('not here')),
      judgeDoubt: () => Promise.reject(new Error('not here')),
      proposals: {
        withdraw: () => Promise.reject(new Error('not here')),
        list: () => Promise.reject(new Error('not here')),
      },
      revertOperation: () => Promise.reject(new Error('not here')),
      updateRecord: async (_project, _type, id, { version, changes }) => {
        await wait(TAKES_MS)
        const text = JSON.stringify(changes)
        if (text.includes('bad')) return refusal('validation_failed', id)
        const before = rowNamed(id)
        if (text.includes('theirs') && before.version === version) {
          const values = merged(before.values, JSON.parse(text.replace('theirs', 'ours')) as Values)
          keep(id, { version: version + 1, values })
          return refusal('version_conflict', id)
        }
        if (before.version !== version) return refusal('version_conflict', id)
        keep(id, { version: version + 1, values: merged(before.values, changes as Values) })
        return answer(id)
      },
      ...NAMES,
    },
    'made-up person',
  )
  const { columns } = view
  const store = stores.of('trial')
  const cells = writeKit.createCellWrites({
    ...{ store, columns, context, parts: writeKit.parts },
    view: {
      ...{ id: view.id, type: 'trial', columns: columns.map(({ path }) => path) },
      spots: columns.flatMap((column) => spotOf(column) ?? []),
    },
    today: () => '2026-12-24',
    ask: async (asked) => {
      const result = await NAMES.options('', '', asked)
      return result.ok ? result.data : null
    },
  })
  const rows = createRowTap()
  rows.attach(cells)
  return { cells, rows }
}
