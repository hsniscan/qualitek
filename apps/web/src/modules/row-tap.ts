import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { RowWrites } from '../grid/types.ts'

/**
 * Between the rows of a table and what is written into them. The rows do not wait for what writing takes:
 * they are read first, and told of it once it is there (`attach`).
 */
export interface RowTap extends RowWrites {
  readonly attach: (writes: CellWrites | null) => void
}

export function createRowTap(): RowTap {
  let writes: CellWrites | null = null
  return {
    attach: (next) => {
      writes = next
    },
    turn: () => writes?.store.turn() ?? 0,
    saw: (rows, turn) => {
      writes?.saw(rows, turn)
    },
    changedSince: (turn) => writes?.store.changedSince(turn) ?? new Set(),
    isWriting: () => writes !== null && (writes.isOpen() || writes.seen().waiting > 0),
  }
}
