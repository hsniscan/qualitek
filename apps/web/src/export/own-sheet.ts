import type { Locale } from '../messages.ts'
import { visible } from '../grid/write/read-cell.ts'
import type { CellRange, CellValue, SheetRow } from '../import/read/contract.ts'

// How a file of this program is told from others when it is read again (decision 0035 §3). Its first row and its first
// column are the program's own and never data, whichever way the file is read; the headings stand in rows 2 and 3.

export const OWN_MARK = 'qualitek:'
const VERSION = '1'
/** Before the path of each column: without it the names of fields were taken for the heading. */
export const PATH_MARK = 'qk:'
/** As Excel counts them. */
export const ROWS = { marks: 1, groups: 2, names: 3, firstData: 4 } as const

/** What stands in the place of a value this person may not see; written in their language, known in both. */
export const CLOSED_WORDS: Readonly<Record<Locale, string>> = {
  tr: 'Görmeye yetkiniz yok',
  en: 'You may not see this',
}
const CLOSED: ReadonlySet<string> = new Set(Object.values(CLOSED_WORDS))
const ANY_CLOSED = new RegExp(Object.values(CLOSED_WORDS).join('|'), 'u')

export interface OwnFile {
  readonly projectId: string
  readonly type: string
  readonly view: string
  readonly locale: string
  /** The day it was made, in the project. */
  readonly day: string
}
export const ownMark = ({ projectId, type, view, locale, day }: OwnFile): string =>
  [`${OWN_MARK}${VERSION}`, projectId, type, view, locale, day].join(';')

export interface OwnRows {
  readonly rows: readonly SheetRow[]
  readonly headingRows: 1 | 2
  /** Where it was made. */
  readonly of: Pick<OwnFile, 'projectId' | 'type' | 'day'>
  /** The paths of its columns, sealed. */
  readonly fileMark: string
  /** By row of the file, what stands in column A; one the person has added has none. */
  readonly marks: ReadonlyMap<number, string>
  /** By column of the file, the one it came from; null: it has none, the person has added it. */
  readonly paths: readonly (string | null)[]
}

/** Null: it is a file like any other. */
export function ownRows(rows: readonly SheetRow[], merges: readonly CellRange[]): OwnRows | null {
  const [first] = rows
  const mark = first?.cells[0]
  if (first?.number !== ROWS.marks || typeof mark !== 'string' || !mark.startsWith(OWN_MARK))
    return null
  const own = new Map(rows.slice(0, 3).map(({ number, cells }) => [number, cells]))
  const heading = headingOf(own.get(ROWS.groups) ?? [], own.get(ROWS.names) ?? [], merges)
  const top = heading.map((cells, at) => ({ number: ROWS.groups + at, hidden: false, cells }))
  const marks = new Map<number, string>()
  const data = rows.flatMap((row) => {
    if (row.number < ROWS.firstData) return []
    const [said] = row.cells
    const cells = row.cells.with(0, null)
    if (typeof said === 'string' && said.trim() !== '') marks.set(row.number, said)
    return cells.every((cell) => cell === null) ? [] : [{ ...row, cells }]
  })
  const [, projectId = '', type = '', , , day = ''] = mark.split(';')
  const sealed = own.get(ROWS.groups)?.[0]
  const fileMark = typeof sealed === 'string' ? sealed : ''
  const paths = first.cells.map((cell, at) =>
    at > 0 && typeof cell === 'string' && cell.startsWith(PATH_MARK)
      ? cell.slice(PATH_MARK.length)
      : null,
  )
  const headingRows = heading.length === 1 ? 1 : 2
  return {
    ...{ rows: [...top, ...data], headingRows, of: { projectId, type, day }, paths },
    ...{ fileMark, marks },
  }
}

/**
 * A column of no group has its name in the lower row, and there the heading over its neighbours at the left would go on
 * over it. Here it stands as a name does whose cell is merged over both rows.
 */
function headingOf(
  groups: readonly CellValue[],
  names: readonly CellValue[],
  merges: readonly CellRange[],
): readonly (readonly CellValue[])[] {
  const isUnder = (at: number): boolean =>
    (groups[at] ?? null) !== null ||
    merges.some(
      ({ fromRow, fromColumn, toColumn }) =>
        fromRow === ROWS.groups && fromColumn <= at + 1 && at + 1 <= toColumn,
    )
  const lower = names.map((name, at) => (at > 0 && isUnder(at) ? name : null))
  const upper = names.map((name, at) => (at === 0 ? null : isUnder(at) ? groups[at] : name) ?? null)
  return lower.every((name) => name === null) ? [upper] : [upper, lower]
}

/** Without the words for what is closed; what else a cell names stays. */
function withoutWords(cell: string): string | null {
  const parts = cell.split(/[;\n]/u).filter((part) => !CLOSED.has(visible(part)))
  return parts.length === 0 ? null : parts.join(';')
}

/**
 * The words for what a person may not see are no value, in any file: such a cell is passed over. `isKey`: in a part of
 * the number it is an error instead, for an empty one would be filled from the row above, and be another record.
 */
export function withoutClosed(
  rows: readonly SheetRow[],
  isKey: (at: number) => boolean,
): readonly SheetRow[] {
  return rows.map((row) => {
    const isSaid = (cell: CellValue): cell is string =>
      typeof cell === 'string' && ANY_CLOSED.test(cell)
    if (!row.cells.some(isSaid)) return row
    const cells = row.cells.map((cell, at): CellValue => {
      if (!isSaid(cell)) return cell
      const rest = withoutWords(cell)
      return rest === null && isKey(at) ? { error: '#N/A' } : rest
    })
    return { ...row, cells }
  })
}
