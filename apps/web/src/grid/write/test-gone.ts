import { isTypedCell } from './pending.ts'
import type { WritesSeen } from './writes-seen.ts'

/**
 * Whether a new row is not saved for nothing but columns that are gone, though something else was typed into it: that
 * keeps no row from being saved.
 */
export function isHeldByGone(
  { problems, newRows }: Pick<WritesSeen, 'problems' | 'newRows'>,
  id: string,
  isGone: (field: string) => boolean,
): boolean {
  const wrong = problems.filter(({ record }) => record === id).flatMap(({ cells }) => cells)
  const row = newRows.find(({ record, openedAt }) => record === id && openedAt === null)
  return (
    wrong.length > 0 &&
    wrong.every(({ trouble, spot }) => trouble?.code === 'unknown_field' && isGone(spot.field)) &&
    row?.cells.some((cell) => isTypedCell(cell) && !isGone(cell.spot.field)) === true
  )
}
