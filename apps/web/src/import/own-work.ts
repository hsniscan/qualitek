import { foldKey } from '@qualitek/engine/records'
import type { OpenedMarks } from '../api/export-schema.ts'
import { OWN_MARKS } from '../api/export-schema.ts'
import type { CompareAnswer } from '../api/imports-schema.ts'
import { CLOSED_WORDS, type OwnRows } from '../export/own-sheet.ts'
import { DIGEST_LENGTH, RowMarks, saidBy } from '../export/row-mark.ts'
import { visible } from '../grid/write/read-cell.ts'
import { shownText } from './file-cell.ts'
import type { Answer, RowAnswer } from './groups.ts'
import type { CellValue, SheetRow } from './read/contract.ts'
import type { ImportTarget } from './targets.ts'

// A file that was taken out of this table and comes back (decision 0035 §5): what of it was touched. What was not is
// never sent. Which record a row is, and what has changed since, only the server says.

export type MovedSaid =
  | { readonly do: 'renumber' }
  | { readonly do: 'new' }
  | { readonly do: 'other'; readonly id: string }
/** Of a cell that was touched and is not written. */
export type AsideCode = 'not_loaded' | 'cut'
export interface AsideCell {
  readonly at: number
  readonly path: string
  readonly code: AsideCode
  readonly text: string
}
/** What is known of a row by its mark. */
interface RowFacts {
  readonly mark: string
  /** False: the server does not know the mark, and nobody can say what was touched. */
  readonly isKnown: boolean
  /** By column of the file. */
  readonly touched: ReadonlySet<number>
  /** Columns nobody has touched, but which an earlier upload of this file has changed in the program. */
  readonly again: ReadonlySet<number>
  /** Columns of which it is not known, as this person does not see all of the field. */
  readonly unsure: ReadonlySet<number>
  readonly emptied: ReadonlySet<number>
  /** Their end never came into the file: what stands there is not the value, whatever was done to it. */
  readonly cut: ReadonlySet<number>
}
export interface OwnSum {
  readonly day: string
  /** Of rows whose mark is known. */
  readonly rows: number
  readonly cells: number
  /** Rows nobody has touched: nothing is written of them. */
  readonly untouched: number
  /** Rows without a mark: the person has added them, and they go by their number. */
  readonly added: number
  /** Cells whose text Excel could not hold, in all of the file: none of them is written. */
  readonly cut: number
  /** Most of the rows have another number than they had: one column may have been sorted by itself. */
  readonly isScattered: boolean
  readonly mixed: readonly MixedAsked[]
}
/** A column whose values look as if they had changed places among the rows. */
export interface MixedAsked {
  readonly path: string
  readonly count: number
  /** The person has said that they are right. */
  readonly isRight: boolean
}
interface Mapped {
  readonly mapping: readonly (string | null)[]
  /** A second record is read from the rows: a column the person has added may be one of it. */
  readonly hasSeconds: boolean
}

/** As much as a cell of Excel holds: what is as long may have been cut, also where no mark says so. */
const LONGEST = 32_766
const CLOSED: ReadonlySet<string> = new Set(Object.values(CLOSED_WORDS))
const isBlank = (raw: CellValue | undefined): boolean => shownText(raw ?? null).trim() === ''
const LEAST_MOVED = 3
const LEAST_LIKELY = { cells: 10, part: 0.9 } as const
const LEAST_WIPED = 10

export class OwnWork {
  #own: OwnRows | null = null
  #targets: ReadonlyMap<string, ImportTarget> = new Map()
  #facts = new Map<number, RowFacts>()
  #queue: readonly SheetRow[] = []
  #rows: ReadonlyMap<number, SheetRow> = new Map()
  #at = 0
  #sent: readonly SheetRow[] = []
  readonly #marks = new RowMarks()
  #mapping: readonly (string | null)[] = []
  /** By row, paths that were touched: also those that only mean another record with what was. */
  #touched = new Map<number, ReadonlySet<string>>()
  /** Of `#touched` those nobody has touched: the file itself has changed them since. */
  #again = new Map<number, ReadonlySet<string>>()
  /** Columns the row says nothing in. */
  #empty = new Map<number, readonly string[]>()
  /** Of `#touched` the cells whose value was deleted, without the parts of the number. */
  #clears = new Map<number, ReadonlySet<string>>()
  /** Copied rows whose records an earlier upload has opened. */
  readonly #met = new Set<number>()
  #source: string | null = null
  #aside = new Map<number, readonly AsideCell[]>()
  #numbered = new Set<number>()
  #copies = new Set<number>()
  #refused = new Map<number, 'key_twice' | 'repeated'>()
  /** Of `repeated` rows: the row that is written for them. */
  #heads = new Map<number, number>()
  /** Rows nobody has touched, kept beside a row that has no mark and may have their number. */
  #quiet = new Set<number>()
  #untouched = 0
  #added = 0
  readonly #said = new Map<number, MovedSaid>()
  #mixed = new Map<string, ReadonlySet<number>>()
  readonly #right = new Set<string>()

  /** `own` null: the file is like any other, and nothing here says anything. */
  begin(own: OwnRows | null, targets: readonly ImportTarget[]): void {
    this.#own = own
    this.#targets = new Map(targets.map((one) => [one.path, one]))
    this.#facts.clear()
    this.#source = null
    this.#queue = own?.rows.filter(({ number }) => own.marks.has(number)) ?? []
    this.#rows = new Map(this.#queue.map((row) => [row.number, row]))
    this.#at = 0
    this.#clear()
    this.forget()
  }
  /** What was found in the rows: of another sheet it says nothing. */
  #clear(): void {
    this.#touched = new Map()
    this.#again = new Map()
    this.#empty = new Map()
    this.#clears = new Map()
    this.#met.clear()
    this.#aside = new Map()
    this.#numbered = new Set()
    this.#copies = new Set()
    this.#refused = new Map()
    this.#heads = new Map()
    this.#quiet = new Set()
    this.#untouched = 0
    this.#added = 0
  }
  get isOn(): boolean {
    return this.#own !== null
  }
  /** What the uploads of this file are known by; null: it is like any other, or is not known. */
  get source(): string | null {
    return this.#source
  }
  /** Other columns or other answers: what was said of the comparison is gone. */
  forget(): void {
    this.#said.clear()
    this.#mixed.clear()
    this.#right.clear()
  }

  // ------------------------------------------------------------------------- the marks
  next(): { readonly fileMark: string; readonly marks: readonly string[] } | null {
    const own = this.#own
    if (own === null || this.#at >= this.#queue.length) return null
    this.#sent = this.#queue.slice(this.#at, this.#at + OWN_MARKS)
    const marks = this.#sent.map(({ number }) => markOf(own.marks.get(number)).mark)
    return { fileMark: own.fileMark, marks }
  }
  told({ paths, rows, source, again }: OpenedMarks): number {
    const own = this.#own
    if (own === null || rows.length !== this.#sent.length)
      throw new Error('the answer is about other rows')
    this.#source = source
    const placeOf = new Map(paths.flatMap((path, i) => (path === null ? [] : [[path, i] as const])))
    this.#sent.forEach((row, i) => {
      const { mark, digests } = markOf(own.marks.get(row.number))
      const keys = rows[i] ?? null
      const [touched, unsure] = [new Set<number>(), new Set<number>()]
      const [emptied, cut] = [new Set<number>(), new Set<number>()]
      const back = new Set<number>()
      const changed = new Set(again?.[i])
      own.paths.forEach((path, at) => {
        if (path === null) return
        const raw = row.cells[at] ?? null
        const isLong = typeof raw === 'string' && raw.length >= LONGEST
        if (isLong) cut.add(at)
        const place = placeOf.get(path)
        const key = place === undefined ? null : (keys?.[place] ?? null)
        const was =
          place === undefined ? '' : digests.slice(place * DIGEST_LENGTH).slice(0, DIGEST_LENGTH)
        if (key === null || was.length < DIGEST_LENGTH) {
          if (!isBlank(raw) && !isClosedWord(raw)) unsure.add(at)
          return
        }
        if (this.#isAsItWas(key, was, raw)) {
          // One that was closed then is no value of before.
          const isValue = !isClosedWord(raw) && this.#isSaid(key, was, raw)
          if (place !== undefined && changed.has(place) && isValue) back.add(at)
          return
        }
        if (this.#marks.digestBy(key, saidBy(null, 'cut')) === was && !isBlank(raw)) {
          cut.add(at)
          // As long as it was: nobody can say whether it was touched.
          if (isLong) return
        }
        touched.add(at)
        if (isBlank(raw)) emptied.add(at)
      })
      this.#facts.set(row.number, {
        ...{ mark, isKnown: keys !== null, touched, again: back, unsure, emptied, cut },
      })
    })
    this.#at += this.#sent.length
    this.#sent = []
    return this.#at
  }
  #isAsItWas(key: string, was: string, raw: CellValue): boolean {
    if (this.#isSaid(key, was, raw)) return true
    // The words for what is closed were written there, or nothing by now: they are no value.
    const isNone = isBlank(raw) || isClosedWord(raw)
    return isNone && this.#marks.digestBy(key, saidBy(null, 'closed')) === was
  }
  #isSaid(key: string, was: string, raw: CellValue): boolean {
    return this.#marks.digestBy(key, saidBy(raw === '' ? null : raw)) === was
  }

  // ------------------------------------------------------------------------- which rows are looked at
  /**
   * Without the rows nobody has touched, but for those a row without a mark may be a copy of. Copies are looked for in
   * all of them, before those are left out (§5).
   */
  sort(rows: readonly SheetRow[], { mapping, hasSeconds }: Mapped): readonly SheetRow[] {
    const own = this.#own
    if (own === null) return rows
    this.#mapping = mapping
    this.#clear()
    const byMark = new Map<string, SheetRow[]>()
    for (const row of rows) {
      const facts = this.#facts.get(row.number)
      if (facts === undefined) continue
      this.#look(row, facts)
      const others = byMark.get(facts.mark)
      if (others === undefined) byMark.set(facts.mark, [row])
      else others.push(row)
    }
    const added = mapping.flatMap((path, at) =>
      (own.paths[at] ?? null) === null && at > 0 && (path !== null || hasSeconds) ? [at] : [],
    )
    const hasAdded = ({ cells }: SheetRow): boolean => added.some((at) => !isBlank(cells[at]))
    for (const same of byMark.values())
      if (same.length > 1) this.#twins(same, hasSeconds ? hasAdded : () => false)
    const isBeside = this.#besideUnmarked(rows)
    return rows.filter((row) => {
      const { number } = row
      if (!this.#facts.has(number)) this.#added += 1
      const isUntouched =
        this.isMarked(number) &&
        !this.#refused.has(number) &&
        (this.#touched.get(number)?.size ?? 0) === 0 &&
        !this.#aside.has(number) &&
        !hasAdded(row)
      if (!isUntouched) return true
      this.#untouched += 1
      if (!isBeside(row)) return false
      this.#quiet.add(number)
      return true
    })
  }
  /**
   * Whether a row without a known mark may have the number of this one: the last part they both say is the same. Too many
   * are found here and never too few; the numbers themselves are compared with those of the other rows (sheet-work.ts).
   */
  #besideUnmarked(rows: readonly SheetRow[]): (row: SheetRow) => boolean {
    const parts = this.#inKey()
      .filter(({ rule }) => rule.type !== 'party')
      .map(({ path }) => this.#mapping.indexOf(path))
      .filter((at) => at !== -1)
      .toReversed()
    const textAt = ({ cells }: SheetRow, at: number): string =>
      foldKey(visible(shownText(cells[at] ?? null)))
    const said = new Map<number, Set<string>>()
    for (const row of rows) {
      if (this.isMarked(row.number)) continue
      const at = parts.find((one) => textAt(row, one) !== '')
      if (at !== undefined) said.set(at, (said.get(at) ?? new Set()).add(textAt(row, at)))
    }
    return (row) => [...said].some(([at, texts]) => texts.has(textAt(row, at)))
  }
  #inKey(): readonly ImportTarget[] {
    return [...this.#targets.values()]
      .filter(({ key }) => key !== undefined)
      .toSorted((a, b) => (a.key?.place ?? 0) - (b.key?.place ?? 0))
  }
  #look({ number, cells }: SheetRow, facts: RowFacts): void {
    const { isKnown, touched, again, unsure, emptied, cut } = facts
    const [paths, back, clears] = [new Set<string>(), new Set<string>(), new Set<string>()]
    const aside: AsideCell[] = []
    this.#mapping.forEach((path, at) => {
      if (!isKnown) {
        if (path !== null) paths.add(path)
        return
      }
      const [raw, from] = [cells[at] ?? null, this.#own?.paths[at] ?? null]
      if (from === null) {
        if (path !== null && !isBlank(raw)) paths.add(path)
        return
      }
      const isKey = path !== null && this.#targets.get(path)?.key !== undefined
      if (unsure.has(at) && !cut.has(at) && path !== null) paths.add(path)
      const isAgain = again.has(at)
      if (!touched.has(at) && !isAgain) return
      const aCell = { at, path: path ?? from, text: shownText(raw) }
      if (path === null) aside.push({ ...aCell, code: 'not_loaded' })
      else if (cut.has(at)) aside.push({ ...aCell, code: 'cut' })
      else {
        paths.add(path)
        if ((emptied.has(at) || isBlank(raw)) && !isKey) clears.add(path)
        if (isAgain) back.add(path)
      }
    })
    // A number is written short beside the one it stands on: with another one there it is that of another record.
    const inKey = this.#inKey()
    let other: 'touched' | 'again' | null = null
    for (const { path, rule } of inKey) {
      const at = this.#mapping.indexOf(path)
      const isLink = rule.type === 'link'
      if (other !== null && isLink && at !== -1 && !isBlank(cells[at])) {
        if (!paths.has(path) && other === 'again') back.add(path)
        paths.add(path)
      }
      if (isLink && paths.has(path) && other !== 'touched')
        other = back.has(path) ? 'again' : 'touched'
    }
    // One the file has given another number, and whose old number it has again, is still its record.
    if (inKey.some(({ path }) => paths.has(path) && !back.has(path))) {
      this.#numbered.add(number)
      const empty = this.#mapping.flatMap((path, at) =>
        path !== null && isBlank(cells[at]) ? [path] : [],
      )
      this.#empty.set(number, [...new Set(empty)])
    }
    this.#touched.set(number, paths)
    if (back.size > 0) this.#again.set(number, back)
    if (clears.size > 0) this.#clears.set(number, clears)
    if (aside.length > 0) this.#aside.set(number, aside)
  }
  /** Rows with one mark: copies of each other. `hasSecond`: something of a second record may stand in the row. */
  #twins(rows: readonly SheetRow[], hasSecond: (row: SheetRow) => boolean): void {
    for (const { number } of rows) if (this.#numbered.has(number)) this.#copies.add(number)
    const same = rows.filter(
      ({ number }) => this.#facts.get(number)?.isKnown && !this.#numbered.has(number),
    )
    if (same.length < 2) return
    // Of the record are the columns it came out with, and those the person has added for it.
    const said = ({ cells }: SheetRow): string =>
      JSON.stringify(
        this.#mapping.map((path, at) =>
          at === 0 || (path === null && (this.#own?.paths[at] ?? null) === null)
            ? ''
            : saidBy(cells[at] ?? null),
        ),
      )
    if (new Set(same.map(said)).size > 1) {
      for (const { number } of same) this.#refused.set(number, 'key_twice')
      return
    }
    // Two that say nothing at all are no more than one of them: neither is listed.
    const isTouched = same.some(({ number }) => (this.#touched.get(number)?.size ?? 0) > 0)
    const [first, ...others] = isTouched ? same : same.filter(hasSecond)
    for (const { number } of others) {
      this.#refused.set(number, 'repeated')
      if (first !== undefined) this.#heads.set(number, first.number)
    }
  }

  // ------------------------------------------------------------------------- of one row, by its number in Excel
  refusalOf(row: number): 'key_twice' | 'repeated' | null {
    return this.#refused.get(row) ?? null
  }
  /** The row that is written for one that says the same. */
  headOf(row: number): number | undefined {
    return this.#heads.get(row)
  }
  hasMark(row: number): boolean {
    return this.#facts.has(row)
  }
  /** Its mark is known: which record it is hangs on no number. */
  isMarked(row: number): boolean {
    return this.#facts.get(row)?.isKnown === true
  }
  /** Nobody has touched it: it is only here so that another row is not taken for its record. */
  isQuiet(row: number): boolean {
    return this.#quiet.has(row)
  }
  /** Columns of the file that say something in this row and are not uploaded. */
  closedIn(row: number): readonly string[] {
    const cells = this.#rows.get(row)?.cells ?? []
    return (this.#own?.paths ?? []).filter(
      (path, at): path is string =>
        path !== null &&
        (this.#mapping[at] ?? null) === null &&
        !isBlank(cells[at]) &&
        !isClosedWord(cells[at] ?? null),
    )
  }
  /** It is the record of its mark, whatever number another row was given. */
  keepsNumber(row: number): boolean {
    return this.isMarked(row) && !this.#numbered.has(row)
  }
  /** Whether the cell says anything: of a row that was not taken out of here all do. */
  isTouched(row: number, path: string): boolean {
    return this.#met.has(row) || (this.#touched.get(row)?.has(path) ?? true)
  }
  isCut(row: number, path: string): boolean {
    return this.#facts.get(row)?.cut.has(this.#mapping.indexOf(path)) === true
  }
  asideOf(row: number): readonly AsideCell[] {
    return this.#aside.get(row) ?? []
  }
  /** Which record a copied row is, before anything else is read of the answer. */
  meet({ row, fromFile }: CompareAnswer): void {
    if (fromFile === undefined) this.#met.delete(row)
    else this.#met.add(row)
  }
  /** Its value was deleted in the file: what the program has there may go as well (§6). */
  isCleared(row: number, path: string): boolean {
    return this.#clears.get(row)?.has(path) === true
  }
  /** `said`: paths the row has a value for all the same, as one was moved there. */
  sentWith(row: number, said: ReadonlySet<string>): object | undefined {
    const facts = this.#facts.get(row)
    if (facts === undefined) return undefined
    const answer = this.#said.get(row)
    const [again, empty] = [this.#again.get(row), this.#empty.get(row)]
    const clears = [...(this.#clears.get(row) ?? [])].filter((path) => !said.has(path))
    return {
      ...{ mark: facts.mark, touched: [...(this.#touched.get(row) ?? [])] },
      ...(again === undefined ? {} : { again: [...again] }),
      ...(clears.length === 0 ? {} : { clears }),
      ...(empty === undefined || empty.length === 0 ? {} : { empty }),
      ...(answer === undefined ? {} : { answer }),
    }
  }
  say(row: number, said: MovedSaid): void {
    this.#said.set(row, said)
  }
  isSaid(row: number): boolean {
    return this.#said.has(row)
  }
  /** It is a copy of another record, or the person says it is one of its own. */
  isOfAnother(row: number): boolean {
    return this.#copies.has(row) || this.#said.get(row)?.do === 'new'
  }
  /** The answer as the page shows it: what the server cannot know of the file is put to it. */
  heard(row: number, answer: RowAnswer): RowAnswer {
    if (!this.#facts.has(row) || answer.is === 'own') return answer
    if (answer.is === 'moved') {
      const gone = [...(this.#facts.get(row)?.emptied ?? [])].flatMap((at) => {
        const path = this.#mapping[at] ?? null
        return path !== null && this.#targets.get(path)?.key !== undefined ? [path] : []
      })
      return {
        ...answer,
        ...(this.#copies.has(row) ? { isCopy: true as const } : {}),
        ...(gone.length === 0 ? {} : { emptied: gone }),
        ...(answer.kept.some(({ path }) => this.isTouched(row, path))
          ? { isHeldBeside: true as const }
          : {}),
      }
    }
    if (answer.is !== 'differs') return answer
    // All of a lost row comes unticked, and is told of in one place.
    if (answer.lost === true)
      return { ...answer, cells: answer.cells.map((cell) => ({ ...cell, changedSince: false })) }
    const unsure = new Set(
      [...(this.#facts.get(row)?.unsure ?? [])].flatMap((at) => this.#mapping[at] ?? []),
    )
    if (unsure.size === 0) return answer
    const cells = answer.cells.map((cell) =>
      unsure.has(cell.path)
        ? ({ ...cell, changedSince: true, isTouchUnknown: true } as const)
        : cell,
    )
    return { ...answer, cells }
  }

  // ------------------------------------------------------------------------- columns whose values changed places
  /** `rows`: what was answered of each row. */
  findMixed(rows: Iterable<readonly [number, RowAnswer | undefined]>): void {
    const found = new Map<
      string,
      { now: string[]; next: string[]; rows: Set<number>; gone: number }
    >()
    const of = (
      path: string,
    ): { now: string[]; next: string[]; rows: Set<number>; gone: number } => {
      const one = found.get(path) ?? { now: [], next: [], rows: new Set(), gone: 0 }
      found.set(path, one)
      return one
    }
    this.#mixed.clear()
    if (this.#own === null) return
    for (const [row, answer] of rows) {
      if (!this.keepsNumber(row)) continue
      for (const path of this.#clears.get(row) ?? []) of(path).gone += 1
      if (answer?.is !== 'differs') continue
      const told = [
        ...answer.cells.filter(({ changedSince }) => !changedSince),
        ...(answer.stands ?? []),
      ]
      for (const { path, now, next } of told) {
        const one = of(path)
        one.now.push(JSON.stringify(now))
        one.next.push(JSON.stringify(next))
        one.rows.add(row)
      }
    }
    for (const [path, { now, next, rows: own, gone }] of found) {
      const all = now.length + gone
      if (own.size === 0 || all < LEAST_MOVED) continue
      const left = new Map<string, number>()
      for (const one of now) left.set(one, (left.get(one) ?? 0) + 1)
      // What stood in a cell that is empty by now is not known: it may be any of the values that came elsewhere.
      let [alike, unknown] = [0, gone]
      for (const one of [...next, ...Array.from({ length: gone }, () => 'null')]) {
        const count = left.get(one) ?? 0
        if (count > 0) {
          left.set(one, count - 1)
          alike += 1
        } else if (one !== 'null' && unknown > 0) {
          unknown -= 1
          alike += 1
        }
      }
      const isLikely = all >= LEAST_LIKELY.cells && alike >= all * LEAST_LIKELY.part
      if (alike === all || isLikely) this.#mixed.set(path, own)
    }
  }
  /** Its cells are ticked one by one, until the person says that the column is right. */
  isMixed(row: number, path: string): boolean {
    return this.isMixedColumn(path) && this.#mixed.get(path)?.has(row) === true
  }
  isMixedColumn(path: string): boolean {
    return !this.#right.has(path) && this.#mixed.has(path)
  }
  sayMixed(path: string, isRight: boolean): void {
    if (isRight) this.#right.add(path)
    else this.#right.delete(path)
  }

  /** Columns of which every value that came out is deleted, where there were many: one may have been by mistake. */
  wiped(): readonly string[] {
    const counts = new Map<string, number>()
    for (const paths of this.#clears.values())
      for (const path of paths) counts.set(path, (counts.get(path) ?? 0) + 1)
    return [...counts].flatMap(([path, count]) => {
      if (count < LEAST_WIPED) return []
      const at = this.#mapping.indexOf(path)
      const isLeft = this.#queue.some(({ cells }) => {
        const raw = cells[at] ?? null
        return !isBlank(raw) && !isClosedWord(raw)
      })
      return isLeft ? [] : [path]
    })
  }

  sum(): OwnSum | null {
    if (this.#own === null) return null
    let [rows, cells, known, cut] = [0, 0, 0, 0]
    for (const { isKnown, touched, cut: short } of this.#facts.values()) {
      cut += short.size
      if (isKnown) known += 1
      if (!isKnown || touched.size === 0) continue
      rows += 1
      cells += touched.size
    }
    const others = [...this.#numbered].filter((row) => this.isMarked(row))
    return {
      ...{ day: this.#own.of.day, rows, cells, untouched: this.#untouched },
      ...{ added: this.#added, cut },
      isScattered: others.length >= LEAST_MOVED && others.length * 2 > known,
      mixed: [...this.#mixed].map(([path, own]) => ({
        ...{ path, count: own.size, isRight: this.#right.has(path) },
      })),
    }
  }
}

/** What was taken out of a list of links, which an upload only adds to. */
export const takenOutOf = (
  answer: RowAnswer | undefined,
): NonNullable<Answer<'same'>['takenOut']> =>
  answer === undefined || answer.is === 'own' ? [] : (answer.takenOut ?? [])

const isClosedWord = (raw: CellValue): boolean =>
  typeof raw === 'string' && CLOSED.has(visible(raw))
function markOf(cell = ''): { readonly mark: string; readonly digests: string } {
  const [mark = '', digests = ''] = cell.trim().split(/\s+/u)
  return { mark, digests }
}
