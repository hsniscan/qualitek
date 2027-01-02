import { foldKey } from '@qualitek/engine/records'
import type { ResolvedCells } from '../../api/records-client.ts'
import type { MappingDocument } from '../../api/imports-schema.ts'
import type { ColumnReading } from '../../grid/paste/column.ts'
import type { CellRule } from '../../grid/write/cell-rule.ts'
import { sheetDay } from '../../grid/write/read-day.ts'
import { visible } from '../../grid/write/read-cell.ts'
import { shownText, type FileCell, type FileCode } from '../file-cell.ts'
import type { CellValue } from '../read/contract.ts'
import type { FixAnswer, FixProposal, Move, RowSoFar } from './contract.ts'
import { fixCheck, movesWith, sourceOf } from './fix-check.ts'
import { planRow, type Misplaced } from './plan-row.ts'

// Values that stand in a wrong column of the file (decision 0034 §4b): what is proposed, what the person said of it, and
// what moves by that. It lives in the Worker, inside SheetWork. Only a value that does not fit its own column is looked
// at, and it is known only by strong evidence: a whole day, an option of a list, or the number of exactly one record.
// A number or a plain text looks like every column, and is never proposed.

export interface FixColumn {
  readonly path: string
  /** Its place in the file, from 0. */
  readonly at: number
  readonly rule: CellRule
  /** Of a link: what all its places have in common. */
  readonly field: string | null
  readonly reading: ColumnReading
}
export interface FixRow {
  /** Its place among the rows. */
  readonly index: number
  readonly row: number
  /** In the order of the columns, as the file has them. */
  readonly cells: readonly CellValue[]
}
/** The file as it is read before anything is moved. */
export interface FixSource {
  /** No part of the number, and none that says whose a record is. */
  readonly columns: readonly FixColumn[]
  readonly rows: readonly FixRow[]
  /** A cell as the column with this place among `columns` would read it. */
  readonly read: (column: number, raw: CellValue) => FileCell
  /** The option a text was said to mean in the column. */
  readonly meant: (path: string, text: string) => string | null
  /** False: nobody has touched the cell, and nothing is proposed of it (import/own-work.ts). */
  readonly isOpen?: (row: number, column: number) => boolean
  readonly today: string
  readonly mapping: MappingDocument
}
export interface FixView {
  readonly id: string
  readonly origin: FixProposal['origin']
  readonly moves: readonly Move[]
  readonly choices: readonly string[] | null
  /** With `choices`: where the value stands. */
  readonly from: string | null
  readonly count: number
  /** Null: nothing was said, and nothing is moved. */
  readonly said: FixAnswer | null
  /** What was said of the same one in an earlier upload: 'move', 'leave' or a path. It is shown, and says nothing. */
  readonly last: string | null
  /** Places that another proposal the person has taken fills, or empties, in the same rows. */
  readonly closed: readonly string[]
}
export interface FixesView {
  readonly proposals: readonly FixView[]
  /** Columns most of whose values belong somewhere else: the mapping is wrong, and not the cells. */
  readonly wrong: readonly string[]
  /** The person went on from all of them as they are. */
  readonly isSeen: boolean
}
export interface FixRowView extends RowSoFar {
  readonly key: readonly string[]
}
/** As the mapping keeps it. */
export interface FixPattern {
  readonly moves: readonly Move[]
  readonly choices: readonly string[] | null
}
export interface KeptFix extends FixPattern {
  readonly answer: string
}
type Resolved = ResolvedCells['resolved']

/** They say nothing of the column: Excel shows no value, or it is not known yet how the column is to be read. */
const NOT_OF_PLACE: ReadonlySet<FileCode> = new Set<FileCode>([
  ...(['no_value', 'formula_error', 'too_narrow', 'exponent', 'ditto_sign'] as const),
  ...(['unclear_format', 'no_year', 'ambiguous_date', 'other_date_order', 'serial_day'] as const),
  ...(['ambiguous_percent', 'nothing_not_said', 'other_decimal_sign', 'ambiguous_number'] as const),
])
/** No number of a record is longer. */
const LONGEST = 100
export const RESOLVED_AT_ONCE = 1000

const isDate = (raw: CellValue): boolean => typeof raw === 'object' && raw !== null && 'date' in raw
const isText = (raw: CellValue): boolean => typeof raw === 'string' || typeof raw === 'number'
const askedText = (raw: CellValue): string => visible(shownText(raw))
const mayBeNumber = (text: string): boolean =>
  text !== '' && text.length <= LONGEST && !/\p{Cc}/u.test(text)
/** Day, month and year, and not only digits: those may be any number. */
function isWholeDay(raw: CellValue, today: string): boolean {
  if (isDate(raw)) return true
  if (typeof raw !== 'string' || /^\d+$/u.test(visible(raw))) return false
  const said = sheetDay(visible(raw), today)
  if (said.kind !== 'day') return false
  return said.whole === undefined ? said.ways.some(({ day }) => day !== null) : said.whole !== null
}

/** Of a proposal with `choices`, what is kept says from where as well: two columns may have the same choices. */
const patternOf = (proposal: FixProposal): FixPattern => {
  const { moves, choices } = proposal
  const from = sourceOf(proposal)
  if (choices === null || from === null) return { moves, choices }
  return { moves: choices.map((to) => ({ from, to })), choices }
}
/** `rows`: the answer was given for these, and for no others. */
interface Said {
  readonly answer: FixAnswer | null
  readonly rows: string
}
interface Held {
  readonly proposal: FixProposal
  readonly indexes: readonly number[]
  readonly rows: string
}
/** What the values of one text in one column are. */
interface Judged {
  readonly fits: boolean
  /** It does not fit, and counts against the column. */
  readonly isWrong: boolean
  readonly places: ReadonlySet<string>
}
/** The same moves, or the same question, in all of these rows. */
interface Pattern {
  readonly moves: readonly Move[]
  readonly from: string | null
  readonly choices: readonly string[] | null
  readonly rows: FixRow[]
}
/** What stands in a cell once it was moved; `from` null: nothing, its value is somewhere else. */
export interface MovedCell {
  readonly raw: CellValue
  readonly from: string | null
}
export type MovedCells = ReadonlyMap<number, ReadonlyMap<string, MovedCell>>
const NOWHERE: ReadonlySet<string> = new Set()
const FITS: Judged = { fits: true, isWrong: false, places: NOWHERE }

export class FixWork {
  readonly #before: (pattern: FixPattern) => string | null
  #source: FixSource | null = null
  /** By column, each of its texts once. */
  #texts: readonly ReadonlyMap<string, CellValue>[] = []
  /** By link, what the server said of a text: whether it names one record, several, or none. */
  readonly #found = new Map<string, Map<string, 'one' | 'many' | 'none'>>()
  #suggested: readonly FixProposal[] = []
  #held: readonly Held[] = []
  #wrong: readonly string[] = []
  readonly #said = new Map<string, Said>()
  #seen = ''

  constructor(before: (pattern: FixPattern) => string | null) {
    this.#before = before
  }

  /** The columns go somewhere else, or it is another sheet: nothing that was said holds. */
  forget(): void {
    this.#source = null
    this.#texts = []
    this.#suggested = []
    this.#held = []
    this.#wrong = []
    this.#said.clear()
    this.#seen = ''
  }

  // ------------------------------------------------------------------------- what the server is asked
  begin(source: FixSource): void {
    this.#source = source
    const texts = source.columns.map(() => new Map<string, CellValue>())
    for (const { cells } of source.rows)
      cells.forEach((raw, i) => {
        if (raw !== null && isText(raw)) texts[i]?.set(askedText(raw), raw)
      })
    this.#texts = texts
  }
  /** Texts that may be numbers of records, of one link at a time; null: all is known. */
  nextTexts(): { readonly path: string; readonly texts: readonly string[] } | null {
    const source = this.#source
    if (source === null) return null
    const links = new Map<string, string>()
    for (const { field, path } of source.columns)
      if (field !== null && !links.has(field)) links.set(field, path)
    const open = new Map([...links.keys()].map((field) => [field, new Set<string>()]))
    const ask = (field: string, text: string): void => {
      if (this.#nameIn(field, text) === null) open.get(field)?.add(text)
    }
    source.columns.forEach((column, i) => {
      for (const [text, raw] of this.#texts[i] ?? []) {
        if (!mayBeNumber(text)) continue
        const { field } = column
        const cell = source.read(i, raw)
        if (field !== null) {
          if (cell.kind !== 'lookup') continue
          ask(field, text)
          if (this.#nameIn(field, text) !== 'none') continue
        } else if (!this.#isStray(column, cell, text)) continue
        if (isWholeDay(raw, source.today)) continue
        for (const other of links.keys()) if (other !== field) ask(other, text)
      }
    })
    for (const [field, texts] of open)
      if (texts.size > 0)
        return { path: links.get(field) ?? field, texts: [...texts].slice(0, RESOLVED_AT_ONCE) }
    return null
  }
  /** `found` null: the person may not ask it, so that nothing is known by it. */
  textsTold(path: string, texts: readonly string[], found: Resolved | null): void {
    const field = this.#source?.columns.find((one) => one.path === path)?.field ?? path
    const known = this.#found.get(field) ?? new Map<string, 'one' | 'many' | 'none'>()
    this.#found.set(field, known)
    texts.forEach((text, i) => {
      const one = found?.[i]
      const many = one !== undefined && ('many' in one || 'elsewhere' in one)
      known.set(foldKey(text), one !== undefined && 'id' in one ? 'one' : many ? 'many' : 'none')
    })
  }
  #nameIn(field: string, text: string): 'one' | 'many' | 'none' | null {
    return this.#found.get(field)?.get(foldKey(text)) ?? null
  }
  /** In a column of no link. */
  #isStray({ path }: FixColumn, cell: FileCell, text: string): boolean {
    if (cell.kind !== 'problem' || NOT_OF_PLACE.has(cell.code)) return false
    return this.#source?.meant(path, text) == null
  }

  // ------------------------------------------------------------------------- what is proposed
  #judge(source: FixSource, i: number, raw: CellValue): Judged {
    const column = source.columns[i]
    const cell = source.read(i, raw)
    if (column === undefined || cell.kind === 'empty') return FITS
    const text = askedText(raw)
    const { field, rule } = column
    const isStray =
      field === null
        ? this.#isStray(column, cell, text)
        : cell.kind === 'lookup' && !['one', 'many'].includes(this.#nameIn(field, text) ?? '')
    if (!isStray) return FITS
    const places = this.#placesOf(source, i, raw, text)
    // A text that is no option is asked about, and a record that is not there is opened: neither says that the column
    // is a wrong one.
    const isAsked = field !== null || rule.type === 'choice'
    return { fits: false, isWrong: !isAsked || places.size > 0, places }
  }
  #placesOf(source: FixSource, own: number, raw: CellValue, text: string): ReadonlySet<string> {
    const isDay = isWholeDay(raw, source.today)
    return new Set(
      source.columns.flatMap(({ path, rule, field, reading }, i) => {
        if (i === own) return []
        if (rule.type === 'date') {
          if (!isDay) return []
          const cell = source.read(i, raw)
          // In which order its parts are is asked once it stands there.
          const isOpen =
            cell.kind === 'problem' &&
            cell.code === 'ambiguous_date' &&
            reading.dateOrder === null &&
            !reading.isMixed
          return cell.kind === 'value' || isOpen ? [path] : []
        }
        if (isDay || !isText(raw)) return []
        if (field !== null) return this.#nameIn(field, text) === 'one' ? [path] : []
        if (rule.type !== 'choice') return []
        const isOption = source.read(i, raw).kind === 'value' || source.meant(path, text) !== null
        return isOption ? [path] : []
      }),
    )
  }

  /** From the file as it is, whatever was moved before. An answer that was given for other rows is none any more. */
  find(): void {
    const source = this.#source
    if (source === null) return
    const { columns } = source
    const known = columns.map(() => new Map<string, Judged>())
    const judge = (i: number, raw: CellValue): Judged => {
      const name = `${typeof raw} ${shownText(raw)}`
      const before = known[i]?.get(name)
      if (before !== undefined) return before
      const judged = this.#judge(source, i, raw)
      known[i]?.set(name, judged)
      return judged
    }
    const tally = columns.map(() => ({ filled: 0, wrong: 0, placed: 0 }))
    const rows: { readonly row: FixRow; readonly all: Misplaced[] }[] = []
    for (const row of source.rows) {
      const all: Misplaced[] = []
      row.cells.forEach((raw, i) => {
        if (source.isOpen?.(row.index, i) === false) return
        const [count, column] = [tally[i], columns[i]]
        if (count === undefined || column === undefined || this.#isEmpty(source, i, raw)) return
        count.filled += 1
        const { isWrong, places } = judge(i, raw)
        if (isWrong) count.wrong += 1
        if (places.size === 0) return
        count.placed += 1
        all.push({ path: column.path, places })
      })
      if (all.length > 0) rows.push({ row, all })
    }
    this.#wrong = columns.flatMap(({ path }, i) => {
      const { filled = 0, wrong = 0, placed = 0 } = tally[i] ?? {}
      return placed > 0 && wrong * 2 > filled ? [path] : []
    })
    const wrong = new Set(this.#wrong)
    const order = new Map(columns.map(({ path, at }) => [path, at]))
    const patterns = new Map<string, Pattern>()
    const add = (
      row: FixRow,
      moves: readonly Move[],
      from: string | null,
      choices: readonly string[] | null,
    ): void => {
      const id = JSON.stringify([moves.map(({ from: a, to }) => [a, to]), from, choices])
      const one = patterns.get(id) ?? { moves, from, choices, rows: [] }
      one.rows.push(row)
      patterns.set(id, one)
    }
    for (const { row, all } of rows) {
      const own = all.flatMap(({ path, places }) => {
        const left = new Set([...places].filter((to) => !wrong.has(to)))
        return wrong.has(path) || left.size === 0 ? [] : [{ path, places: left }]
      })
      const cells = this.#cellsOf(source, row)
      const plan = planRow(own, (path) => (cells[path] ?? '') === '', order)
      if (plan.moves.length > 0) add(row, plan.moves, null, null)
      for (const { from, choices } of plan.asks) add(row, [], from, choices)
    }
    const made = [...patterns].flatMap(([id, { moves, from, choices, rows: own }]) => {
      const shown = from === null ? pathsOf(moves) : [from, ...(choices ?? [])]
      const examples = own.slice(0, 3).map((row) => this.#rowSoFar(source, row, shown))
      const counted = { count: own.length, rows: rangesOf(own) }
      return this.#checked(
        source,
        { id, origin: 'rule', moves, choices, examples, ...counted },
        own,
      )
    })
    const suggested = this.#suggested.flatMap((one) => {
      const isMeant = ({ row }: FixRow): boolean =>
        one.rows.some(([first, last]) => row >= first && row <= last)
      return this.#checked(source, one, source.rows.filter(isMeant))
    })
    this.#held = [...made, ...suggested].toSorted((a, b) => b.proposal.count - a.proposal.count)
    for (const [id, { rows: of }] of [...this.#said])
      if (this.#held.find(({ proposal }) => proposal.id === id)?.rows !== of) this.#said.delete(id)
  }
  /** What somebody else proposes: it goes through the same check, and is shown and answered in the same way. */
  suggest(all: readonly FixProposal[]): void {
    this.#suggested = all.map((one) => ({ ...one, id: `suggested ${one.id}`, origin: 'suggested' }))
  }
  /** With the rows that pass: none, and it is not shown. What it says of their number is not taken from it. */
  #checked(source: FixSource, proposal: FixProposal, rows: readonly FixRow[]): readonly Held[] {
    const check = this.#check()
    const own = rows.filter((row) => check(proposal, this.#rowSoFar(source, row), source.mapping))
    if (own.length === 0) return []
    const from = sourceIn(proposal)
    const shown = from === null ? pathsOf(proposal.moves) : [from, ...(proposal.choices ?? [])]
    const now = {
      ...{ ...proposal, count: own.length, rows: rangesOf(own) },
      examples: own.slice(0, 3).map((row) => this.#rowSoFar(source, row, shown)),
    }
    const indexes = own.map(({ index }) => index)
    return [{ proposal: now, indexes, rows: JSON.stringify(rangesOf(own)) }]
  }
  #check(): ReturnType<typeof fixCheck> {
    const open = new Set(this.#source?.columns.map(({ path }) => path))
    for (const path of this.#wrong) open.delete(path)
    return fixCheck((path) => open.has(path))
  }
  /** A sign that means nothing is no value, unless the person said that it is one. */
  #isEmpty(source: FixSource, i: number, raw: CellValue): boolean {
    if (typeof raw !== 'string') return raw === null
    const cell = source.read(i, raw)
    return cell.kind === 'empty' || (cell.kind === 'problem' && cell.code === 'nothing_not_said')
  }
  #cellsOf(source: FixSource, { cells }: FixRow): Readonly<Record<string, string>> {
    return Object.fromEntries(
      source.columns.map(({ path }, i) => {
        const raw = cells[i] ?? null
        return [path, this.#isEmpty(source, i, raw) ? '' : shownText(raw)]
      }),
    )
  }
  #rowSoFar(source: FixSource, row: FixRow, paths?: readonly string[]): RowSoFar {
    const cells = this.#cellsOf(source, row)
    if (paths === undefined) return { row: row.row, cells }
    return {
      row: row.row,
      cells: Object.fromEntries(paths.map((path) => [path, cells[path] ?? ''])),
    }
  }

  // ------------------------------------------------------------------------- what the person says
  #one(id: string): Held | undefined {
    return this.#held.find(({ proposal }) => proposal.id === id)
  }
  #movesOf({ proposal }: Held): readonly Move[] | null {
    return movesWith(proposal, this.#said.get(proposal.id)?.answer ?? null)
  }
  /** Paths that other proposals the person has taken touch in any of these rows. */
  #touched(one: Held): ReadonlySet<string> {
    const rows = new Set(one.indexes)
    return new Set(
      this.#held.flatMap((other) => {
        const moves = other === one ? null : this.#movesOf(other)
        if (moves === null || !other.indexes.some((index) => rows.has(index))) return []
        return moves.flatMap(({ from, to }) => [from, to])
      }),
    )
  }
  say(answer: FixAnswer): void {
    const one = this.#one(answer.id)
    if (one === undefined) return
    const moves = movesWith(one.proposal, answer)
    if (answer.do === 'move') {
      const touched = this.#touched(one)
      if (moves?.some(({ from, to }) => touched.has(from) || touched.has(to)) !== false) return
    }
    this.#said.set(answer.id, { answer, rows: one.rows })
    // Going on from it was a yes to what was ticked then.
    this.#seen = ''
  }
  #shown(): string {
    return JSON.stringify([
      this.#held.map(({ proposal, rows }) => [proposal.id, rows]),
      this.#wrong,
    ])
  }
  /** The person goes on: what is not ticked stays where it is. */
  goOn(): void {
    this.#seen = this.#shown()
    for (const { proposal, rows } of this.#held)
      if (!this.#said.has(proposal.id))
        this.#said.set(proposal.id, { answer: { id: proposal.id, do: 'leave' }, rows })
  }
  /** By row and path, once the person went on. Each row is checked once more, as the file has it. */
  moved(): MovedCells {
    const all = new Map<number, Map<string, MovedCell>>()
    const source = this.#source
    if (source === null || this.#seen !== this.#shown()) return all
    const check = this.#check()
    const at = new Map(source.columns.map(({ path }, i) => [path, i]))
    for (const one of this.#held) {
      const moves = this.#movesOf(one)
      if (moves === null) continue
      const asked: FixProposal = { ...one.proposal, moves, choices: null }
      for (const index of one.indexes) {
        const row = source.rows[index]
        const own = all.get(index) ?? new Map<string, MovedCell>()
        if (row === undefined || moves.some(({ from, to }) => own.has(from) || own.has(to)))
          continue
        if (!check(asked, this.#rowSoFar(source, row), source.mapping)) continue
        for (const { from } of moves) own.set(from, { raw: null, from: null })
        for (const { from, to } of moves)
          own.set(to, { raw: row.cells[at.get(from) ?? -1] ?? null, from })
        all.set(index, own)
      }
    }
    return all
  }

  view(): FixesView {
    return {
      wrong: this.#wrong,
      isSeen: this.#held.length + this.#wrong.length === 0 || this.#seen === this.#shown(),
      proposals: this.#held.map((one) => {
        const { id, origin, moves, choices, count } = one.proposal
        return {
          ...{ id, origin, moves, choices, count, from: sourceIn(one.proposal) },
          said: this.#said.get(id)?.answer ?? null,
          last: this.#before(patternOf(one.proposal)),
          closed: [...this.#touched(one)],
        }
      }),
    }
  }
  /** The rows of one, a window of them, with their places among all. */
  list(
    id: string,
    from: number,
    count: number,
  ): readonly (RowSoFar & { readonly index: number })[] {
    const [source, one] = [this.#source, this.#one(id)]
    if (source === null || one === undefined) return []
    const shown = Object.keys(one.proposal.examples[0]?.cells ?? {})
    return one.indexes.slice(from, from + count).flatMap((index) => {
      const row = source.rows[index]
      return row === undefined ? [] : [{ ...this.#rowSoFar(source, row, shown), index }]
    })
  }
  answers(): readonly KeptFix[] {
    return this.#held.flatMap(({ proposal }) => {
      const answer = this.#said.get(proposal.id)?.answer
      if (answer === undefined || answer === null) return []
      const said = answer.do === 'move' ? (answer.to ?? 'move') : 'leave'
      return [{ ...patternOf(proposal), answer: said }]
    })
  }
}

const pathsOf = (moves: readonly Move[]): readonly string[] => [
  ...new Set(moves.flatMap(({ from, to }) => [from, to])),
]
const sourceIn = (proposal: FixProposal): string | null =>
  proposal.choices === null ? null : sourceOf(proposal)
/** Rows that follow each other in the file, whatever Excel leaves out between them. */
function rangesOf(rows: readonly FixRow[]): readonly (readonly [number, number])[] {
  const ranges: [number, number][] = []
  let before = -2
  for (const { index, row } of rows) {
    const last = ranges.at(-1)
    if (last !== undefined && index === before + 1) last[1] = row
    else ranges.push([row, row])
    before = index
  }
  return ranges
}
