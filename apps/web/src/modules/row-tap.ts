import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { GridRow, RowWrites } from '../grid/types.ts'

/**
 * Between the rows of a table and what is written into them. The rows do not wait for what writing takes:
 * they are read first, and told of it once it is there (`attach`).
 */
export interface RowTap extends RowWrites {
  readonly attach: (writes: CellWrites | null) => void
}

const NONE: readonly GridRow[] = []

export function createRowTap(): RowTap {
  let writes: CellWrites | null = null
  let stop = (): void => undefined
  const listeners = new Set<() => void>()
  const tell = (): void => {
    for (const listener of [...listeners]) listener()
  }
  return {
    attach: (next) => {
      stop()
      writes = next
      stop = next?.subscribe(tell) ?? ((): void => undefined)
      tell()
    },
    newRows: (since) => writes?.newRows(since) ?? NONE,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    returnedSince: (since) => writes?.store.returnedSince(writes.view.id, since) ?? [],
    turn: () => writes?.store.turn() ?? 0,
    saw: (rows, turn) => {
      writes?.saw(rows, turn)
    },
    changedSince: (turn) => writes?.store.changedSince(turn) ?? new Set(),
    isWriting: () => writes !== null && (writes.isOpen() || writes.seen().waiting > 0),
  }
}
