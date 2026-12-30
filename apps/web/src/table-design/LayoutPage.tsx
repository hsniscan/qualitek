import { isFrozen } from '@qualitek/engine/arrange'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { LayoutColumn } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import { labelText } from '../ui/show.ts'
import type { ArrangingSeen } from './design-state.ts'
import {
  blocksIn,
  draftOf,
  headingOf,
  isGroup,
  movesIn,
  type LayoutAct,
  type LayoutBlock,
  type LayoutPlace,
} from './layout-draft.ts'
import { LockIcon } from './layout-icons.tsx'
import { LayoutRow, type RowPlace } from './LayoutRow.tsx'
import { sayDesign } from './messages-design.ts'
import { dragClass, ROW, useRowDrag } from './use-row-drag.ts'

export interface LayoutPageProps {
  readonly context: CellContext
  readonly arranging: ArrangingSeen
  /** The summary is on its way: nothing is changed under it. */
  readonly isBusy: boolean
  /** Says whether it was taken. */
  readonly onAct: (act: LayoutAct) => boolean
}

interface Neighbour {
  readonly row: string
  readonly name: string
  readonly isGroup: boolean
}

/** What a row is known by: a block, or a column in one. The first column of a block has the name of the block. */
const rowOf = ({ block, column }: LayoutPlace): string =>
  column === undefined ? `block:${block}` : `column:${column}`

/**
 * "Sıra ve görünüm": every column in the order everybody finds it, to be moved, and hidden from the table of everybody
 * (decision 0031, 6b-6, Adım 3). Nothing here holds before it was read once more and agreed to.
 */
export function LayoutPage({ context, arranging, isBusy, onAct }: LayoutPageProps): ReactElement {
  const { t, locale } = context
  const { layout, draft } = arranging
  const say = sayDesign(locale)
  const listRef = useRef<HTMLUListElement>(null)
  /** The row whose new place is asked for. */
  const [opened, setOpened] = useState<string | null>(null)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  /** Read out: what is on the screen says it to whoever sees it. */
  const [told, setTold] = useState('')
  const blocks = useMemo(() => blocksIn(layout, draft), [layout, draft])
  const moves = useMemo(() => movesIn(layout, draft), [layout, draft])
  const before = useMemo(() => new Set(draftOf(layout).hidden), [layout])
  const hidden = useMemo(() => new Set(draft.hidden), [draft.hidden])
  const fixed = layout.columns.filter(isFrozen)

  const nameOf = ({ label, path }: LayoutColumn): string => labelText(label, locale, path)
  const nameOfBlock = (block: LayoutBlock): string => {
    const { id, columns } = block
    return isGroup(block)
      ? headingOf(block, blocks, (label) => labelText(label, locale, id))
      : columns.map(nameOf).join('')
  }
  const placeText = (name: string, isOfGroup: boolean): string =>
    say(isOfGroup ? 'beside_group' : 'beside', { name })

  const places = useMemo(
    () =>
      new Map<string, LayoutPlace>(
        blocks.flatMap(({ id, columns }): (readonly [string, LayoutPlace])[] => [
          [rowOf({ block: id }), { block: id }],
          ...columns.map(({ path }): readonly [string, LayoutPlace] => [
            rowOf({ block: id, column: path }),
            { block: id, column: path },
          ]),
        ]),
      ),
    [blocks],
  )
  const move = (place: LayoutPlace, at: number): boolean => {
    if (!onAct({ is: 'move', place, at })) return false
    const block = blocks.find(({ id }) => id === place.block)
    const column = block?.columns.find(({ path }) => path === place.column)
    if (block === undefined) return true
    const [name, n] =
      column === undefined
        ? [nameOfBlock(block), blocks.length]
        : [nameOf(column), block.columns.length]
    setTold(t('columns_place', { name, at: at + 1, n }))
    return true
  }
  /** The row somebody has dragged: they go on at it. */
  const dropped = useRef<string | null>(null)
  const { drag, onGrip } = useRowDrag((row, at) => {
    const place = places.get(row)
    if (place !== undefined && !isBusy && move(place, at)) dropped.current = row
  })
  const hold = useCallback(
    (event: Parameters<typeof onGrip>[0]): void => {
      if (!isBusy) onGrip(event)
    },
    [isBusy, onGrip],
  )
  // After a move the focus is on what made it, or on the row that was dragged; and that is in sight.
  useLayoutEffect(() => {
    const list = listRef.current
    const row = dropped.current
    dropped.current = null
    if (row !== null)
      [...(list?.querySelectorAll<HTMLElement>(`[${ROW}]`) ?? [])]
        .find((one) => one.getAttribute(ROW) === row)
        ?.querySelector<HTMLElement>('.layout-move')
        ?.focus({ preventScroll: true })
    const focused = document.activeElement
    if (focused === null || list?.contains(focused) !== true) return
    // Missing where nothing is laid out.
    if (typeof focused.scrollIntoView === 'function') focused.scrollIntoView({ block: 'nearest' })
  }, [draft.order])
  // What was asked for under a row at the end of the page is not to be looked for.
  useLayoutEffect(() => {
    const strip = opened === null ? null : listRef.current?.querySelector('.layout-strip')
    if (strip != null && typeof strip.scrollIntoView === 'function')
      strip.scrollIntoView({ block: 'nearest' })
  }, [opened])

  const turn = (columns: readonly LayoutColumn[], isShown: boolean): void => {
    if (!isBusy) onAct({ is: 'show', paths: columns.map(({ path }) => path), isShown })
  }
  /** Both change what stands here and nothing else. */
  const take = (is: 'mine' | 'ready'): void => {
    if (!isBusy && onAct({ is }))
      setTold(say(is === 'mine' ? 'layout_was_mine' : 'layout_was_ready'))
  }
  const isTurned = ({ path }: LayoutColumn): boolean => hidden.has(path) !== before.has(path)
  const listed = (all: readonly string[]): string => all.join(t('list_separator'))

  /** What a row of either list has in common. */
  const common = (place: LayoutPlace, at: number, all: readonly Neighbour[]): RowPlace => {
    const row = rowOf(place)
    const rows = all.map((one) => one.row)
    return {
      ...{ row, at, say, onGrip: hold, isBusy },
      dragged: dragClass(rows, row, drag),
      isOpen: opened === row,
      onOpen: () => {
        setOpened((last) => (last === row ? null : row))
      },
      places: [
        say('layout_first'),
        ...all.filter((one) => one.row !== row).map((one) => placeText(one.name, one.isGroup)),
      ],
      onMove: (to) => {
        if (!isBusy) move(place, to)
      },
    }
  }
  const neighbours = blocks.map((block) => ({
    ...{ row: rowOf({ block: block.id }), name: nameOfBlock(block), isGroup: isGroup(block) },
  }))

  return (
    <>
      <p role="status" className="visually-hidden">
        {told}
      </p>
      <div className="design-pad layout-top">
        <p>{say('layout_intro')}</p>
        <div className="layout-ways">
          {(['mine', 'ready'] as const).map((is) => (
            <button
              key={is}
              type="button"
              className="button-quiet"
              aria-disabled={isBusy}
              onClick={() => {
                take(is)
              }}
            >
              {say(is === 'mine' ? 'layout_mine' : 'layout_ready')}
            </button>
          ))}
        </div>
      </div>
      {fixed.length === 0 ? null : (
        <p className="layout-fixed">
          <LockIcon />
          <span>{t('columns_fixed', { names: listed(fixed.map(nameOf)) })}</span>
        </p>
      )}
      <ul
        ref={listRef}
        className={drag === null ? 'layout-list' : 'layout-list is-dragging'}
        aria-label={say('columns')}
      >
        {blocks.map((block, at) => {
          const { id, columns } = block
          const name = nameOfBlock(block)
          const isOfMany = isGroup(block)
          const seen = columns.filter(({ path }) => !hidden.has(path)).length
          const isMoved = moves.blocks.has(id)
          const isNeeded = columns.every(({ needed }) => needed === true)
          const inside = columns.map((column) => ({
            ...{ row: rowOf({ block: id, column: column.path }), name: nameOf(column) },
            isGroup: false,
          }))
          return (
            <LayoutRow
              key={id}
              {...common({ block: id }, at, neighbours)}
              name={name}
              detail={listed([
                ...(isNeeded ? [say('layout_needed')] : []),
                ...(seen === 0 ? [say('hidden_for_all')] : []),
                ...(isOfMany && seen === columns.length && !isNeeded
                  ? [say('columns_in', { n: String(seen) })]
                  : []),
                ...(seen > 0 && seen < columns.length
                  ? [t('columns_some', { n: seen, all: columns.length })]
                  : []),
                ...(isMoved ? [say('layout_moved')] : []),
              ])}
              shown={isNeeded ? null : seen === 0 ? false : seen === columns.length ? true : 'some'}
              onShown={(isShown) => {
                turn(columns, isShown)
              }}
              isChanged={
                isMoved ||
                columns.some((column) => isTurned(column) || moves.columns.has(column.path))
              }
              {...(isOfMany
                ? {
                    fold: {
                      label: t('columns_inside', { name }),
                      isUnfolded: unfolded.has(id),
                      onFold: () => {
                        setUnfolded((last) =>
                          last.has(id)
                            ? new Set([...last].filter((one) => one !== id))
                            : new Set([...last, id]),
                        )
                      },
                    },
                  }
                : {})}
            >
              {isOfMany && unfolded.has(id) ? (
                <ul className="layout-inside" aria-label={name}>
                  {columns.map((column, place) => {
                    const { path, needed } = column
                    const isGone = hidden.has(path)
                    const isMovedInside = moves.columns.has(path)
                    return (
                      <LayoutRow
                        key={path}
                        {...common({ block: id, column: path }, place, inside)}
                        name={nameOf(column)}
                        detail={listed([
                          ...(needed === true ? [say('layout_needed')] : []),
                          ...(isGone ? [say('hidden_for_all')] : []),
                          ...(isMovedInside ? [say('layout_moved')] : []),
                        ])}
                        shown={needed === true ? null : !isGone}
                        onShown={(isShown) => {
                          turn([column], isShown)
                        }}
                        isChanged={isTurned(column) || isMovedInside}
                      />
                    )
                  })}
                </ul>
              ) : null}
            </LayoutRow>
          )
        })}
      </ul>
    </>
  )
}
