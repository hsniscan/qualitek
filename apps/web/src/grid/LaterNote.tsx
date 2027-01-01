import type { ReactElement } from 'react'
import type { CellContext } from './cell-value.ts'
import type { GridNow } from './Grid.tsx'
import { HEADING } from './keys.ts'
import type { GridLayout } from './layout.ts'
import { laterText } from './later-text.ts'
import type { Room } from './use-viewport.ts'

const WIDTH = 280

/**
 * Why a column is empty, under its heading while somebody stands on it: an empty result must not be
 * read as work that was not done (decision 0021, section 4). Over the table and not in it, where the
 * edge would cut it. A screen reader has the same text with the heading.
 */
export function LaterNote({
  context: { t },
  layout,
  room,
  now,
}: {
  readonly context: CellContext
  readonly layout: GridLayout
  readonly room: Room
  readonly now: GridNow | null
}): ReactElement | null {
  if (now?.active?.row !== HEADING || !now.focused) return null
  const column = layout.columns[now.active.column]
  if (column === undefined || column.parts.every(({ later }) => later === undefined)) return null
  const left = column.frozen ? column.left : layout.frozenWidth + column.left - now.left
  return (
    <p
      className="grid-note"
      aria-hidden="true"
      style={{ left: Math.max(0, Math.min(left, room.width - WIDTH)), maxWidth: WIDTH }}
    >
      {t(laterText(column.parts.find(({ later }) => later !== undefined)?.later))}
    </p>
  )
}
