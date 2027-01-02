import type { ExportRow } from '../api/export-schema.ts'
import { letterOf } from '../import/read/cells.ts'
import type { CellValue } from '../import/read/contract.ts'
import { sheetWriter, type Look, type SheetWriter } from '../import/problems/xlsx-writer.ts'
import { labelText } from '../ui/show.ts'
import { exportedCell, type CellWords, type FileColumn } from './cells.ts'
import { ownMark, PATH_MARK, ROWS, type OwnFile } from './own-sheet.ts'
import { RowMarks, saidBy } from './row-mark.ts'

// The file itself (decision 0035 §3). Nothing may come into it that the server did not give this person for it: every
// name is that of a column of the file, and the paths of all of them stand in it sealed.

export interface SheetColumn extends FileColumn {
  /** An upload writes what stands under it. */
  readonly isRead: boolean
}
export interface SheetPlan extends OwnFile {
  readonly name: string
  readonly columns: readonly SheetColumn[]
  readonly words: CellWords
  readonly fileMark: string
}

/** In letters; a name that needs more is broken into lines. */
const WIDTH = { least: 11, most: 26 }
/** What is wider than that would leave no room for the others beside it. */
const MOST_FROZEN = 6

export class ExportSheet {
  readonly #plan: SheetPlan
  readonly #sheet: SheetWriter
  readonly #marks = new RowMarks()

  constructor(plan: SheetPlan) {
    this.#plan = plan
    const { columns, words, name } = plan
    const names = columns.map(({ label, path, unit }) => {
      const text = labelText(label, words.locale, path)
      return unit === undefined ? text : `${text} (${unit})`
    })
    const groups = groupsOf(columns, words.locale)
    const last = columns.findLastIndex(({ key }) => key === true)
    this.#sheet = sheetWriter(name, {
      look: {
        widths: [
          null,
          ...names.map((text) => Math.min(WIDTH.most, Math.max(WIDTH.least, text.length + 4))),
        ],
        frozen: {
          rows: ROWS.names,
          columns: last === -1 || last >= MOST_FROZEN ? 0 : last + 2,
        },
        filterRow: ROWS.names,
        merges: groups.flatMap(({ from, to }) =>
          from === to
            ? []
            : [
                `${letterOf(from + 2)}${String(ROWS.groups)}:${letterOf(to + 2)}${String(ROWS.groups)}`,
              ],
        ),
      },
    })
    const over = new Map(groups.map(({ from, text }) => [from, text]))
    const isOver = (at: number): boolean => groups.some(({ from, to }) => from <= at && at <= to)
    this.#sheet.add({
      cells: [ownMark(plan), ...columns.map(({ path }) => `${PATH_MARK}${path}`)],
      isHidden: true,
    })
    this.#sheet.add({
      cells: [plan.fileMark, ...columns.map((_, at) => over.get(at) ?? null)],
      looks: [undefined, ...columns.map((_, at) => (isOver(at) ? 'heading' : undefined))],
    })
    this.#sheet.add({
      // Excel sorts by the headings of this row: the first cell is not empty, or column A would stay where it is.
      cells: ['Qualitek', ...names],
      looks: [undefined, ...columns.map(({ isRead }): Look => (isRead ? 'heading' : 'closed'))],
    })
  }

  add(rows: readonly ExportRow[]): void {
    const { columns, words } = this.#plan
    for (const row of rows) {
      this.#marks.setRow(row.cellKey)
      const cells: CellValue[] = ['']
      const looks: (Look | undefined)[] = [undefined]
      let digests = ''
      for (const column of columns) {
        const { value, state, isMisfit } = exportedCell(row, column, columns, words)
        digests += this.#marks.digest(column.path, saidBy(value, state))
        cells.push(value)
        looks.push(isMisfit ? 'misfit' : undefined)
      }
      cells[0] = `${row.mark} ${digests}`
      this.#sheet.add({ cells, looks })
    }
  }
  end(): Blob {
    return this.#sheet.end()
  }
}

/** A heading over each run of neighbours that have the same one, as the table draws them. */
function groupsOf(
  columns: readonly SheetColumn[],
  locale: CellWords['locale'],
): readonly { readonly from: number; readonly to: number; readonly text: string }[] {
  const found: { from: number; to: number; text: string; id: string }[] = []
  columns.forEach(({ top }, at) => {
    const before = found.at(-1)
    if (top === undefined) return
    if (before?.id === top.id && before.to === at - 1) before.to = at
    else found.push({ from: at, to: at, id: top.id, text: labelText(top.label, locale, '') })
  })
  return found.filter(({ text }) => text !== '')
}
