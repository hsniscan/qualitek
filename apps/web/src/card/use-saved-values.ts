import { useEffect, useState } from 'react'
import type { CellWrites } from '../grid/write/cell-writes.ts'

/** So long it is said of a value that it was saved. */
export const SAID_MS = 2000
const NONE: ReadonlySet<string> = new Set()

interface Told {
  readonly cells: CellWrites | null
  readonly record: string | null
  readonly operation: string | undefined
  /** What was on its way when it was looked at last. */
  readonly onWay: string
  readonly saved: ReadonlySet<string>
}

/** The values that were typed on this card and saved a moment ago: not what was undone, nor what was typed in the table. */
export function useSavedValues(
  cells: CellWrites | null,
  record: string | null,
): ReadonlySet<string> {
  const seen = cells?.seen()
  const paths =
    cells === null || record === null || seen?.unsettled.has(record) !== true
      ? []
      : cells.columns.flatMap(({ path, write }) =>
          write !== undefined && seen.cellAt(record, write) !== undefined ? [path] : [],
        )
  const last = seen?.saved.findLast((one) => one.view === cells?.view.id && one.record === record)
  const operation = last?.operation
  const onWay = paths.join('\n')
  const [told, setTold] = useState<Told>({ cells, record, operation, onWay, saved: NONE })
  if (told.cells !== cells || told.record !== record) {
    setTold({ cells, record, operation, onWay, saved: NONE })
  } else if (told.operation !== operation || told.onWay !== onWay) {
    const was = new Set(told.onWay.split('\n'))
    const saved =
      told.operation === operation || last === undefined || cells === null
        ? told.saved
        : new Set(
            last.spots.flatMap((spot) => {
              const path = cells.columnAt(spot, cells.view.id)?.path
              return path !== undefined && was.has(path) ? [path] : []
            }),
          )
    setTold({ cells, record, operation, onWay, saved })
  }
  const { saved } = told
  useEffect(() => {
    if (saved.size === 0) return undefined
    const timer = window.setTimeout(() => {
      setTold((now) => (now.saved === saved ? { ...now, saved: NONE } : now))
    }, SAID_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [saved])
  return saved
}
