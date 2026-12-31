import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactElement,
} from 'react'
import '../../styles/grid-page.css'
import { useBackClosesIt } from '../../ui/back.ts'
import { ChevronDownIcon, ChevronRightIcon } from '../../ui/icons.tsx'
import { labelText } from '../../ui/show.ts'
import { columnUse } from '../cell-use.ts'
import { FullPanel } from '../FullPanel.tsx'
import type { GridColumn, GridRow } from '../types.ts'
import { NOTHING_TYPED, type EditWay } from '../typing.ts'
import type { EditStart, NewRowPageProps } from '../writing.ts'
import { CellEditor } from './CellEditor.tsx'
import { spotKey } from './cell-spot.ts'
import { cellWrites, spotOf, type CellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { pageText } from './messages-page.ts'
import { remedyOf } from './problem-lines.ts'
import { rowFields, type RowFields } from './row-fields.ts'
import { RowField } from './RowField.tsx'
import { RowPageNotes, stuckBeside, type LeftRow } from './RowPageNotes.tsx'
import { RowQuestion } from './RowQuestion.tsx'
import { AFTER_BOX_MS, useQuiet } from './use-quiet.ts'
import type { NewRowSeen } from './writes-seen.ts'

/** Where the person is on the page of one row. */
interface PageState {
  readonly record: string
  readonly marked: string
  /** The field that is open. */
  readonly edit: { readonly start: EditStart; readonly path: string } | null
  readonly isMoreOpen: boolean
  /** How often they have asked for it to be saved and it could not be: what is missing is said from then on. */
  readonly tries: number
  /** What stood in the row when it came: a field does not move while they type. */
  readonly came: ReadonlySet<string>
  /**
   * What is in italics is told of: of the row as it came, for the fields stand under it and do not move while they are
   * filled in. Also where it is still to come, with what is linked in the row.
   */
  readonly isAlong: boolean
  /** Something was not taken by a box, and this is why. */
  readonly hint: string | null
  /** What they do once it is known what becomes of the row; null: nothing is asked. */
  readonly asking: 'close' | 'show' | null
}
const begun = (props: RowPageProps): PageState => {
  const { record, path, isMoreOpen, seen, columns, writes, row, create } = props
  return {
    ...{ record, marked: path, edit: null, isMoreOpen, tries: 0, asking: null, hint: null },
    came: cameWith(seen, columns),
    isAlong:
      create.carry.some(({ gives }) => gives !== undefined) ||
      [...(writes.over(row)?.cells.values() ?? [])].some(({ look }) => look === 'carried'),
  }
}

const ONWARD: Readonly<Record<EditWay, 1 | -1>> = {
  ...{ next: 1, below: 1, down: 1, right: 1 },
  ...{ before: -1, above: -1, up: -1, left: -1 },
}

/** Of what is there already in a row that nobody has typed into; not what the server writes by itself. */
const cameWith = ({ cells }: NewRowSeen, columns: readonly GridColumn[]): ReadonlySet<string> => {
  const keys = new Set(
    cells
      .filter(({ isCarried, isPreset }) => isCarried === true && isPreset !== true)
      .map(({ spot }) => spotKey(spot)),
  )
  return new Set(
    columns.flatMap((column) => {
      const spot = spotOf(column)
      return spot !== null && keys.has(spotKey(spot)) ? [column.path] : []
    }),
  )
}

/**
 * A new row where its number is a single cell (decision 0024, section 10.7): the same row of the queue that stands
 * under the table, its fields one under the other. Its boxes are those of the table. For as long as the page is there
 * only the page says in which row the person is, so that nothing sends or takes away what they are looking at.
 */
export function NewRowPage(props: NewRowPageProps): ReactElement | null {
  const { record, onClose } = props
  const writes = cellWrites(props.writes)
  useSyncExternalStore(writes.subscribe, writes.seen)
  const found = writes.draftRow(record)
  const isThere = found?.seen.isSent === false
  useLayoutEffect(() => {
    // It was thrown away, or has gone to the server: neither happens while they stand in it.
    if (!isThere) onClose(null)
  }, [isThere, onClose])
  useLayoutEffect(() => {
    const row = writes.draftRow(record)?.row
    if (row === undefined) return
    writes.stand(row)
    writes.store.fillOnPage(record)
  }, [writes, record])
  return found === null || !isThere ? null : (
    <RowPage {...props} writes={writes} row={found.row} seen={found.seen} />
  )
}

interface RowPageProps extends NewRowPageProps {
  readonly writes: CellWrites
  readonly row: GridRow
  readonly seen: NewRowSeen
}

function RowPage(props: RowPageProps): ReactElement {
  const { writes, context, name, about, columns, create, record, path, row, seen, rows } = props
  const { isCovered, onRow, onClose, onList, onPlace } = props
  const { locale } = context
  const id = useId()
  const [state, setState] = useState(() => begun(props))
  if (state.record !== record) setState(begun(props))
  const put = (next: Partial<PageState>): void => {
    setState((last) => ({ ...last, ...next }))
  }
  const { marked, edit, isMoreOpen, tries, asking, came, isAlong, hint } = state
  useLayoutEffect(() => {
    onPlace({ record, path: marked, isMoreOpen })
  }, [onPlace, record, marked, isMoreOpen])
  const [left, setLeft] = useState<readonly LeftRow[]>([])
  const quiet = useQuiet()
  /** Only since the page came: whoever has touched twice what opened it does not mean the field that lies there now. */
  const opening = useQuiet()
  useBackClosesIt()

  const fields = useMemo(() => rowFields(columns, create, row, came), [columns, create, row, came])
  const drawn = [
    ...fields.first,
    ...(isMoreOpen ? fields.more.flatMap((group) => group.columns) : []),
  ]
  const over = writes.over(row)
  const missing = new Set(seen.missing.map(spotKey))
  const isMissing = (column: GridColumn): boolean => {
    const spot = spotOf(column)
    return spot !== null && missing.has(spotKey(spot))
  }
  /** Known to be wrong; not a number that is asked about: that goes on waiting in the table. */
  const isWrong = (column: GridColumn): boolean => {
    const cell = writes.problemAt(row, column)
    if (cell === null || over?.cells.get(column.path)?.look === 'asks') return false
    // Its column is gone: nobody can put it right, and the row goes without it.
    if (cell.isApart === true) return false
    // What the server had against the row may be over by now.
    return !(cell.isOfRow === true && remedyOf(writes, { record, column, cell }) === 'again')
  }
  const isHeldBy = (column: GridColumn): boolean => isMissing(column) || isWrong(column)
  const holding = allOf(fields).find(isHeldBy)

  useMarked(`${id}-${marked}`, `${record} ${marked} ${String(tries)}`, edit !== null)
  const wasCovered = useRef(isCovered)
  useLayoutEffect(() => {
    if (wasCovered.current && !isCovered) quiet.begin()
    wasCovered.current = isCovered
  }, [isCovered, quiet])

  const end = (way: EditWay | null): void => {
    const at = edit === null ? -1 : drawn.findIndex((column) => column.path === edit.path)
    const step = way === null ? 0 : ONWARD[way]
    const to = drawn
      .slice(step === 1 ? at + 1 : 0, step === -1 ? at : undefined)
      .filter((column) => columnUse(row, column) === 'open')
      .at(step === 1 ? 0 : -1)
    if (step !== 0 && to !== undefined) {
      openAt(to, null, true)
      return
    }
    quiet.begin(AFTER_BOX_MS)
    put({ edit: null })
  }
  const title = context.t('grid_new_row', { name })
  const openAt = (column: GridColumn, typed: string | null, isOnward = false): void => {
    const start: EditStart = {
      ...{ ...NOTHING_TYPED, typed, run: column.path, isSheet: true },
      mode: typed === null && !isOnward ? 'fix' : 'type',
      ...(isOnward ? { isOnward } : {}),
    }
    put({
      marked: column.path,
      hint: null,
      edit: {
        start: {
          ...start,
          ofRow: pageText(locale, 'row', { name: title, number: writes.numberIn(record) }),
        },
        path: column.path,
      },
    })
  }

  /** The row is left as it is, and is saved now if it can be. */
  const go = (to: 'close' | 'show'): void => {
    const [only, ...more] = to === 'show' ? stuckBeside(writes, record) : []
    if (only !== undefined && more.length === 0 && writes.hasPage(only)) {
      onRow(only, wrongIn(writes, only, columns) ?? path)
      return
    }
    // With the page gone the table says again where they are, and that is in none of its new rows.
    onClose(writes.draftRow(record) === null ? null : record)
    if (to === 'show') onList()
  }
  /** False: something is missing or wrong, and they are led there. */
  const take = (): boolean => {
    if (holding !== undefined) {
      const isFolded = !fields.first.includes(holding)
      put({
        ...{ marked: holding.path, tries: tries + 1, asking: null },
        ...(isFolded ? { isMoreOpen: true } : {}),
      })
      return false
    }
    writes.store.accept(record)
    const saved = { record, number: writes.numberIn(record) }
    setLeft((last) => [...last.filter((one) => one.record !== record), saved])
    return true
  }
  const save = (): void => {
    if (take()) go('close')
  }
  const saveAndNext = (): void => {
    if (!take()) return
    const all = rows()
    const own = all.findIndex((one) => one.id === record)
    // What comes along is of the row they have just seen, also when that is not the last one.
    const next = writes.addRow(own === -1 ? all : all.slice(0, own + 1), null)
    if (next === null) go('close')
    else onRow(next.row.id, next.path)
  }
  const leave = (to: 'close' | 'show'): void => {
    // As it is now: the browser may have closed what was open in it only just before.
    if (writes.draftRow(record)?.seen.isBegun === true) put({ asking: to })
    else go(to)
  }

  const isNew = useRef(record)
  useLayoutEffect(() => {
    if (isNew.current === record) return
    isNew.current = record
    quiet.begin()
    const body = document.getElementById(id)?.closest('.filter-panel-body')
    if (body != null) body.scrollTop = 0
  }, [record, quiet, id])

  const pressed = (work: () => void) => (): void => {
    if (!quiet.isNow()) work()
  }
  const fieldId = (column: GridColumn): string => `${id}-${column.path}`
  const field = (column: GridColumn): ReactElement => (
    <RowField
      key={column.path}
      {...{ writes, context, column }}
      id={fieldId(column)}
      read={row}
      row={over?.row ?? row}
      cover={over?.cells.get(column.path)}
      isMissing={tries > 0 && isMissing(column)}
      isMarked={column.path === marked}
      isLocked={columnUse(row, column) !== 'open'}
      onOpen={(letter) => {
        if (letter !== null || !opening.isNow()) openAt(column, letter)
      }}
    >
      {edit?.path === column.path ? (
        <OpenField
          key={edit.path}
          {...{ writes, context, column, end, row }}
          start={edit.start}
          onHint={() => {
            put({ hint: cellsText(locale, 'one_cell') })
          }}
        />
      ) : null}
    </RowField>
  )
  const more = fields.more.flatMap((group) => group.columns)
  const filled = more.filter((column) => isFilled(writes, row, column)).length
  return (
    <FullPanel
      title={title}
      about={about}
      closeLabel={pageText(locale, 'close')}
      isAskedFirst
      onKeyDownCapture={ignoreHeld}
      onClose={() => {
        leave('close')
      }}
      notes={
        <RowPageNotes
          {...{ writes, context, record, left, columns, hint, fieldId }}
          onShow={() => {
            leave('show')
          }}
        />
      }
      foot={
        <>
          <button
            type="button"
            className="button-secondary"
            aria-disabled={quiet.isOn || undefined}
            onClick={pressed(save)}
          >
            {pageText(locale, 'save')}
          </button>
          <button
            type="button"
            className="button-primary"
            aria-disabled={quiet.isOn || undefined}
            onClick={pressed(saveAndNext)}
          >
            {pageText(locale, 'save_next')}
          </button>
        </>
      }
    >
      <div id={id} data-row-page={record} className="row-page">
        {isAlong ? <p className="row-page-about">{pageText(locale, 'came')}</p> : null}
        <ul className="row-fields">{fields.first.map(field)}</ul>
        {more.length === 0 ? null : (
          <button
            type="button"
            className="row-page-more"
            aria-expanded={isMoreOpen}
            onClick={() => {
              put({ isMoreOpen: !isMoreOpen })
            }}
          >
            {isMoreOpen ? <ChevronDownIcon /> : <ChevronRightIcon />}
            <span>{pageText(locale, 'more')}</span>
            {filled === 0 ? null : (
              <span className="row-page-filled">{pageText(locale, 'filled', { n: filled })}</span>
            )}
          </button>
        )}
        {isMoreOpen
          ? fields.more.map(({ top, columns: own }) => (
              <section key={top?.id ?? ''}>
                {top === null ? null : <h3>{labelText(top.label, locale, top.id)}</h3>}
                <ul className="row-fields">{own.map(field)}</ul>
              </section>
            ))
          : null}
      </div>
      {asking === null ? null : (
        <RowQuestion
          locale={locale}
          canSave={holding === undefined}
          onSave={() => {
            if (take()) go(asking)
          }}
          onKeep={() => {
            go(asking)
          }}
          onDiscard={() => {
            writes.discard(record)
            go(asking)
          }}
          onStay={() => {
            quiet.begin()
            put({ asking: null })
          }}
        />
      )}
    </FullPanel>
  )
}

const allOf = ({ first, more }: RowFields): readonly GridColumn[] => [
  ...first,
  ...more.flatMap(({ columns }) => columns),
]

const isFilled = (writes: CellWrites, row: GridRow, column: GridColumn): boolean =>
  writes.textOf(row, column) !== '' || writes.problemAt(row, column) !== null

/** The first field of another row that keeps it from being saved. */
function wrongIn(
  writes: CellWrites,
  record: string,
  columns: readonly GridColumn[],
): string | null {
  const row = writes.draftRow(record)?.row
  const found = columns.find(
    (column) => row !== undefined && writes.problemAt(row, column) !== null,
  )
  return found?.path ?? null
}

/** A key held down presses whatever it has led to as well: the next row, and the one after it. */
function ignoreHeld(event: KeyboardEvent): void {
  const isPress = event.key === 'Enter' || event.key === ' '
  if (event.repeat && isPress && event.target instanceof HTMLButtonElement) event.preventDefault()
}

/** The marked field has the focus, and is in sight; not while a box is open. */
function useMarked(id: string, what: string, isOpen: boolean): void {
  useEffect(() => {
    if (isOpen) return
    const field = document.getElementById(id)
    field?.focus({ preventScroll: true })
    const place: Partial<HTMLElement> | null = field
    place?.scrollIntoView?.({ block: 'nearest' })
  }, [id, what, isOpen])
}

/** The box of one field, over the page: the same as in the table, and by its row and its column. */
function OpenField({
  writes,
  context,
  column,
  row,
  start,
  end,
  onHint,
}: Pick<RowPageProps, 'writes' | 'context' | 'row'> & {
  readonly column: GridColumn
  readonly start: EditStart
  readonly end: (way: EditWay | null) => void
  readonly onHint: () => void
}): ReactElement {
  // Taken away without an end of it: what was typed is listed, and not lost.
  useLayoutEffect(
    () => () => {
      writes.leave(start)
    },
    [writes, start],
  )
  return <CellEditor {...{ writes, context, column, start, onHint }} record={row} onEnd={end} />
}
