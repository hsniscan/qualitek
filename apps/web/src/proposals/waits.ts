import type { Proposal } from '../api/proposals-schema.ts'
import type { Waits } from '../grid/write/asked.ts'

/** What a cell, a card and a window are told of a value that waits (decision 0034 §7). */
export const waitsOf = (one: Proposal): Waits & { readonly record: string } => ({
  ...{ id: one.id, record: one.recordId, path: one.path, value: one.value },
  ...{ canDecide: one.canDecide, isOwn: one.canWithdraw },
  ...{ before: one.before, isChanged: one.isChanged },
})
