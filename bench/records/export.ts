/**
 * What a file of 30,000 welds costs the database (decision 0035 §9): their ids once, then part after part, 200 records
 * with every column of the weld log; and the marks of 400 rows that come back. Without HTTP and without the page.
 */
import { EXPORT_LIMITS, exportRows, listIds, seenPaths, viewDefinition } from '../../libs/engine/src/index.ts'
import type { Access, RecordReader } from '../../libs/engine/src/index.ts'
import type { ScopedDb } from '../../db/src/query.ts'
import { accessOf, WHO } from './world.ts'

const LOG = 'weld_log_grid'
const ROWS = 30_000
const MAX = 100_000
/** The whole file is to be there in 60 seconds, two parts at a time: 150 parts of 800 ms. */
const LIMIT = 800

type InScope = <T>(work: (tx: ScopedDb) => Promise<T>) => Promise<T>
interface Line {
  readonly name: string
  readonly limit: number
  readonly work: (tx: ScopedDb) => Promise<unknown>
}

export async function exportLines(
  inScope: InScope,
  reader: (access: Access) => RecordReader,
): Promise<readonly Line[]> {
  const lines: Line[] = []
  for (const [name, who] of [
    ['taşeron', WHO.sub],
    ['bütün kayıtları gören', WHO.wide],
  ] as const) {
    const access = accessOf(who)
    const grant = access.record('weld', 'export')
    const read = access.record('weld', 'read')
    const columns = viewDefinition(access, LOG)?.view.exports?.columns
    if (grant === null || read === null || columns === undefined) throw new Error(`${name}: no grant`)
    const all = (tx: ScopedDb): ReturnType<typeof listIds> =>
      listIds(tx, reader(access), grant, { view: LOG, columns, sort: [] }, MAX)
    const found = await inScope(all)
    if (!found.ok) throw new Error(`${name}: ${found.code}`)
    const ids = found.ids.slice(0, ROWS)
    let part = 0
    const next = (size: number): readonly string[] => {
      const from = (part * size * 7) % Math.max(ids.length - size, 1)
      part += 1
      return ids.slice(from, from + size)
    }
    lines.push(
      { name: `${name}: ${String(found.ids.length)} kaydın kimlikleri`, limit: 5000, work: all },
      {
        name: `${name}: 200 satır, ${String(columns.length)} sütun`,
        limit: LIMIT,
        work: (tx) => exportRows(tx, reader(access), grant, { ids: next(EXPORT_LIMITS.rows), columns }),
      },
      {
        name: `${name}: 400 işaretin açılması`,
        limit: 2 * LIMIT,
        work: (tx) => seenPaths(tx, reader(access), read, { ids: next(EXPORT_LIMITS.marks), paths: columns }),
      },
    )
  }
  return lines
}
