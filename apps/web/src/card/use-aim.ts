import { useCallback, useEffect, useState, type RefObject } from 'react'
import type { CardLayout } from '../api/card-schemas.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { ShownInCard } from '../grid/writing.ts'
import { placeWith } from './card-lines.ts'
import type { CardAt } from './card-reader.ts'
import type { FoldedBoxes } from './folded-boxes.ts'
import type { CardHand } from './use-card-hand.ts'

export interface AimOptions {
  readonly at: CardAt
  readonly aim?: ShownInCard | null
  readonly onAimed?: () => void
  readonly onTab: (id: string) => void
  readonly cells: CellWrites | null
  /** Null: the record is still being read. */
  readonly hand: CardHand | null
  readonly layout: CardLayout | null
  readonly openTab: string | undefined
  readonly folded: FoldedBoxes
}

/** Leads to a value: its tab and its box are opened, it is in sight and has the focus. The answer does the same from inside. */
export function useAim(
  options: AimOptions,
  panelRef: RefObject<HTMLElement | null>,
): (path: string) => void {
  const { at, aim = null, onAimed, onTab, cells, hand, layout, openTab, folded } = options
  const [own, setOwn] = useState<{ readonly id: string; readonly path: string } | null>(null)
  const isAimed = aim !== null && aim.type === at.type && aim.record === at.id
  const isReady = cells !== null && hand !== null && layout !== null
  const path = !isReady
    ? undefined
    : own?.id === at.id
      ? own.path
      : isAimed
        ? cells.columnAt(aim.spot, cells.view.id)?.path
        : undefined
  // Not one this person writes by now: the card is there, and says what there is to say.
  const isLost = isReady && isAimed && path === undefined
  const place = path === undefined || layout === null ? undefined : placeWith(layout, path)
  const { tab, box } = place ?? {}
  const { onFold } = folded
  const isFolded = box !== undefined && folded.ids.includes(box)
  const onFocus = hand?.onFocus
  useEffect(() => {
    if (isLost) onAimed?.()
    if (path === undefined || onFocus === undefined) return
    if (tab !== undefined && tab !== openTab) {
      onTab(tab)
      return
    }
    if (isFolded) {
      onFold(box, false)
      return
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only now it is drawn
    setOwn(null)
    onAimed?.()
    onFocus(path)
    const places = panelRef.current?.querySelectorAll<HTMLElement>('[data-why], [data-value]') ?? []
    const found: Partial<HTMLElement> | undefined = [...places].findLast(
      ({ dataset }) => (dataset['why'] ?? dataset['value']) === path,
    )
    // Not in a browser that lays nothing out.
    found?.scrollIntoView?.({ block: 'nearest' })
  }, [isLost, path, tab, box, isFolded, onFold, openTab, onTab, onAimed, onFocus, panelRef])

  const { id } = at
  return useCallback(
    (to: string) => {
      setOwn({ id, path: to })
    },
    [id],
  )
}
