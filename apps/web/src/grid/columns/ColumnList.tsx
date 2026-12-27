import type { ColumnBlock } from '@qualitek/engine/arrange'
import { useLayoutEffect, useRef, useState, type ReactElement, type RefObject } from 'react'
import { ChevronDownIcon, SortDownIcon, SortUpIcon } from '../../ui/icons.tsx'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import { arrangedBlocks, moved, withShown, type Arrangement } from './arrangement.ts'
import { ColumnName, hiddenFor, PART, ShownBox, walk, whereabouts } from './column-row.tsx'

export interface ColumnListProps {
  readonly context: CellContext
  /** All of the table, in the order of the definition. */
  readonly columns: readonly GridColumn[]
  readonly arrangement: Arrangement
  readonly onArrange: (arrangement: Arrangement) => void
  /** The groups that are folded over the table. */
  readonly folded: ReadonlySet<string>
  readonly onChoose: (path: string) => void
  /** Reads something out. */
  readonly onSay: (text: string) => void
}

/** After a move the focus is still on the button that made it; so is the row it is in, on screen. */
function useFocusInSight(listRef: RefObject<HTMLElement | null>, order: unknown): void {
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (focused === null || listRef.current?.contains(focused) !== true) return
    // Missing where nothing is laid out.
    if (typeof focused.scrollIntoView === 'function') focused.scrollIntoView({ block: 'nearest' })
  }, [listRef, order])
}

/** Every column that can be moved, in its place; those of a group under it, when it is opened. */
export function ColumnList(props: ColumnListProps): ReactElement {
  const { context, columns, arrangement, onArrange, folded, onChoose, onSay } = props
  const { t, locale } = context
  const listRef = useRef<HTMLUListElement>(null)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  const blocks = arrangedBlocks(columns, arrangement)
  const hidden = new Set(arrangement.hidden)
  useFocusInSight(listRef, arrangement.order)

  const nameOf = ({ name, path }: GridColumn): string => labelText(name, locale, path)
  const nameOfBlock = ({ id, group, columns: inside }: ColumnBlock<GridColumn>): string =>
    group !== null && inside.length > 1
      ? labelText(group, locale, id)
      : inside.map(nameOf).join(t('list_separator'))
  const onShown = (changed: readonly GridColumn[], isShown: boolean): void => {
    onArrange(withShown(columns, arrangement, changed, isShown))
  }
  const onMove = (place: Parameters<typeof moved>[2], way: 1 | -1): void => {
    const next = moved(columns, arrangement, place, way)
    onArrange(next)
    const now = arrangedBlocks(columns, next)
    const block = now.find(({ id }) => id === place.block)
    if (block === undefined) return
    const column = block.columns.find(({ path }) => path === place.column)
    const [name, at, n] =
      column === undefined
        ? [nameOfBlock(block), now.indexOf(block), now.length]
        : [nameOf(column), block.columns.indexOf(column), block.columns.length]
    onSay(t('columns_place', { name, at: at + 1, n }))
  }

  return (
    <ul ref={listRef} className="columns-list" aria-label={t('columns')} onKeyDown={walk}>
      {blocks.map((block, at) => {
        const { id, columns: inside } = block
        const isGroup = inside.length > 1
        const isOpen = isGroup && unfolded.has(id)
        const name = nameOfBlock(block)
        const seen = inside.filter(({ path }) => !hidden.has(path))
        const shown = seen.length
        // Said only where it is neither all nor nothing: the box says those.
        const some =
          shown === 0 || shown === inside.length
            ? null
            : t('columns_some', { n: shown, all: inside.length })
        const insideId = `columns-${id}`
        return (
          <li key={id}>
            <div className="columns-row">
              <ShownBox
                name={some === null ? name : `${name} ${some}`}
                state={shown === 0 ? false : shown === inside.length ? true : 'some'}
                onChange={(isShown) => {
                  onShown(inside, isShown)
                }}
              />
              <ColumnName
                {...{ t, name, onChoose }}
                label={name}
                // To a group: to the first of it that is in the table.
                path={seen[0]?.path ?? null}
                detail={some ?? (shown === 0 ? hiddenFor(t, inside) : null)}
              />
              {isGroup ? (
                <button
                  type="button"
                  className="columns-button columns-fold"
                  aria-label={t('columns_inside', { name })}
                  title={t('columns_inside', { name })}
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? insideId : undefined}
                  {...{ [PART]: 'fold' }}
                  onClick={() => {
                    setUnfolded((last) =>
                      last.has(id)
                        ? new Set([...last].filter((one) => one !== id))
                        : new Set([...last, id]),
                    )
                  }}
                >
                  <ChevronDownIcon />
                </button>
              ) : null}
              <MoveButtons
                {...{ context, name }}
                isFirst={at === 0}
                isLast={at === blocks.length - 1}
                onMove={(way) => {
                  onMove({ block: id }, way)
                }}
              />
            </div>
            {isOpen ? (
              <ul id={insideId} className="columns-inside" aria-label={name}>
                {inside.map((column, place) => (
                  <li key={column.path} className="columns-row">
                    <ShownBox
                      name={nameOf(column)}
                      state={!hidden.has(column.path)}
                      onChange={(isShown) => {
                        onShown([column], isShown)
                      }}
                    />
                    <ColumnName
                      {...{ t, onChoose }}
                      label={labelText(column.label, locale, column.path)}
                      name={nameOf(column)}
                      path={hidden.has(column.path) ? null : column.path}
                      detail={whereabouts(t, column, hidden, folded)}
                    />
                    <MoveButtons
                      {...{ context }}
                      name={nameOf(column)}
                      isFirst={place === 0}
                      isLast={place === inside.length - 1}
                      onMove={(way) => {
                        onMove({ block: id, column: column.path }, way)
                      }}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

interface MoveButtonsProps {
  readonly context: CellContext
  readonly name: string
  readonly isFirst: boolean
  readonly isLast: boolean
  readonly onMove: (way: 1 | -1) => void
}

function MoveButtons({
  context: { t },
  name,
  isFirst,
  isLast,
  onMove,
}: MoveButtonsProps): ReactElement {
  const button = (way: 1 | -1, isAtEnd: boolean): ReactElement => {
    const label = t(way === 1 ? 'columns_down' : 'columns_up', { name })
    return (
      <button
        type="button"
        className="columns-button"
        aria-label={label}
        title={label}
        // Not `disabled`: whoever has just moved it here keeps the focus.
        aria-disabled={isAtEnd}
        {...{ [PART]: way === 1 ? 'down' : 'up' }}
        onClick={() => {
          if (!isAtEnd) onMove(way)
        }}
      >
        {way === 1 ? <SortDownIcon /> : <SortUpIcon />}
      </button>
    )
  }
  return (
    <>
      {button(-1, isFirst)}
      {button(1, isLast)}
    </>
  )
}
