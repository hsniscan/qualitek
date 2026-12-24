import type { ApiResult } from '../../src/api/contract.ts'
import type { ReadRecord, WroteRecord } from '../../src/api/records-client.ts'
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
/** Groups are written item by item; everything else as a whole. */
const merged = (before: Values, changes: Values): Values =>
  Object.fromEntries(
    [...new Set([...Object.keys(before), ...Object.keys(changes)])].map((name) => {
      const [old, next] = [before[name], changes[name]]
      if (next === undefined) return [name, old]
      const isGroup = typeof next === 'object' && next !== null && !Array.isArray(next)
      return [name, isGroup ? merged((old ?? {}) as Values, next as Values) : next]
    }),
  )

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
  })
  const rows = createRowTap()
  rows.attach(cells)
  return { cells, rows }
}
