import type { OpenedMarks } from '../api/export-schema.ts'
import { OWN_MARKS } from '../api/export-schema.ts'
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
export type AsideCode = 'not_loaded' | 'cut' | 'emptied'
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
  /** Rows that are not sent at all. */
  readonly untouched: number
  readonly emptied: number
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

export class OwnWork {
  #own: OwnRows | null = null
  #targets: ReadonlyMap<string, ImportTarget> = new Map()
  #facts = new Map<number, RowFacts>()
  #queue: readonly SheetRow[] = []
  #at = 0
  #sent: readonly SheetRow[] = []
  readonly #marks = new RowMarks()
  #mapping: readonly (string | null)[] = []
  /** By row, paths that were touched: also those that only mean another record with what was. */
  #touched = new Map<number, ReadonlySet<string>>()
  #aside = new Map<number, readonly AsideCell[]>()
  #numbered = new Set<number>()
  #copies = new Set<number>()
  #refused = new Map<number, 'key_twice' | 'repeated'>()
  #untouched = 0
  readonly #said = new Map<number, MovedSaid>()
  #mixed = new Map<string, ReadonlySet<number>>()
  readonly #right = new Set<string>()

  /** `own` null: the file is like any other, and nothing here says anything. */
  begin(own: OwnRows | null, targets: readonly ImportTarget[]): void {
    this.#own = own
    this.#targets = new Map(targets.map((one) => [one.path, one]))
    this.#facts.clear()
    this.#queue = own?.rows.filter(({ number }) => own.marks.has(number)) ?? []
    this.#at = 0
    this.forget()
  }
  get isOn(): boolean {
    return this.#own !== null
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
  told({ paths, rows }: OpenedMarks): number {
    const own = this.#own
    if (own === null || rows.length !== this.#sent.length)
      throw new Error('the answer is about other rows')
    const placeOf = new Map(paths.flatMap((path, i) => (path === null ? [] : [[path, i] as const])))
    this.#sent.forEach((row, i) => {
      const { mark, digests } = markOf(own.marks.get(row.number))
      const keys = rows[i] ?? null
      const [touched, unsure] = [new Set<number>(), new Set<number>()]
      const [emptied, cut] = [new Set<number>(), new Set<number>()]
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
        if (this.#isAsItWas(key, was, raw)) return
        if (this.#marks.digestBy(key, saidBy(null, 'cut')) === was && !isBlank(raw)) {
          cut.add(at)
          // As long as it was: nobody can say whether it was touched.
          if (isLong) return
        }
        touched.add(at)
        if (isBlank(raw)) emptied.add(at)
      })
      this.#facts.set(row.number, {
        ...{ mark, isKnown: keys !== null, touched, unsure, emptied, cut },
      })
    })
    this.#at += this.#sent.length
    this.#sent = []
    return this.#at
  }
  #isAsItWas(key: string, was: string, raw: CellValue): boolean {
    const is = (said: string): boolean => this.#marks.digestBy(key, said) === was
    if (is(saidBy(raw === '' ? null : raw))) return true
    // The words for what is closed were written there, or nothing by now: they are no value.
    return (isBlank(raw) || isClosedWord(raw)) && is(saidBy(null, 'closed'))
  }

  // ------------------------------------------------------------------------- which rows are looked at
  /** Without the rows nobody has touched. Copies are looked for in all of them, before those are left out (§5). */
  sort(rows: readonly SheetRow[], { mapping, hasSeconds }: Mapped): readonly SheetRow[] {
    const own = this.#own
    if (own === null) return rows
    this.#mapping = mapping
    this.#touched = new Map()
    this.#aside = new Map()
    this.#numbered = new Set()
    this.#copies = new Set()
    this.#refused = new Map()
    const byMark = new Map<string, SheetRow[]>()
    for (const row of rows) {
      const facts = this.#facts.get(row.number)
      if (facts === undefined) continue
      this.#look(row, facts)
      const others = byMark.get(facts.mark)
      if (others === undefined) byMark.set(facts.mark, [row])
      else others.push(row)
    }
    for (const same of byMark.values()) if (same.length > 1) this.#twins(same)
    const added = mapping.flatMap((path, at) =>
      (own.paths[at] ?? null) === null && at > 0 && (path !== null || hasSeconds) ? [at] : [],
    )
    const kept = rows.filter(
      ({ number, cells }) =>
        !this.#facts.has(number) ||
        this.#refused.has(number) ||
        this.#facts.get(number)?.isKnown === false ||
        (this.#touched.get(number)?.size ?? 0) > 0 ||
        this.#aside.has(number) ||
        added.some((at) => !isBlank(cells[at])),
    )
    this.#untouched = rows.length - kept.length
    return kept
  }
  #look({ number, cells }: SheetRow, { isKnown, touched, unsure, emptied, cut }: RowFacts): void {
    const paths = new Set<string>()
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
      if (!touched.has(at)) return
      const aCell = { at, path: path ?? from, text: shownText(raw) }
      if (path === null) aside.push({ ...aCell, code: 'not_loaded' })
      else if (emptied.has(at) && !isKey) aside.push({ ...aCell, code: 'emptied' })
      else if (cut.has(at)) aside.push({ ...aCell, code: 'cut' })
      else paths.add(path)
    })
    // A number is written short beside the one it stands on: with another one there it is that of another record.
    const inKey = [...this.#targets.values()]
      .filter(({ key }) => key !== undefined)
      .toSorted((a, b) => (a.key?.place ?? 0) - (b.key?.place ?? 0))
    let isOther = false
    for (const { path, rule } of inKey) {
      const at = this.#mapping.indexOf(path)
      if (isOther && rule.type === 'link' && at !== -1 && !isBlank(cells[at])) paths.add(path)
      if (rule.type === 'link' && paths.has(path)) isOther = true
    }
    if (inKey.some(({ path }) => paths.has(path))) this.#numbered.add(number)
    this.#touched.set(number, paths)
    if (aside.length > 0) this.#aside.set(number, aside)
  }
  /** Rows with one mark: copies of each other. */
  #twins(rows: readonly SheetRow[]): void {
    for (const { number } of rows) if (this.#numbered.has(number)) this.#copies.add(number)
    const same = rows.filter(
      ({ number }) => this.#facts.get(number)?.isKnown && !this.#numbered.has(number),
    )
    const [first, ...others] = same
    if (first === undefined || others.length === 0) return
    const said = ({ cells }: SheetRow): string =>
      JSON.stringify(
        Array.from(this.#own?.paths ?? [], (_, at) => (at === 0 ? '' : saidBy(cells[at] ?? null))),
      )
    const isOne = others.every((row) => said(row) === said(first))
    // Two that say nothing at all are no more than one of them: neither is listed.
    if (isOne && (this.#touched.get(first.number)?.size ?? 0) === 0) return
    if (!isOne) this.#refused.set(first.number, 'key_twice')
    for (const { number } of others) this.#refused.set(number, isOne ? 'repeated' : 'key_twice')
  }

  // ------------------------------------------------------------------------- of one row, by its number in Excel
  refusalOf(row: number): 'key_twice' | 'repeated' | null {
    return this.#refused.get(row) ?? null
  }
  hasMark(row: number): boolean {
    return this.#facts.has(row)
  }
  /** It is the record of its mark, whatever number another row was given. */
  keepsNumber(row: number): boolean {
    return this.#facts.get(row)?.isKnown === true && !this.#numbered.has(row)
  }
  /** Whether the cell says anything: of a row that was not taken out of here all do. */
  isTouched(row: number, path: string): boolean {
    return this.#touched.get(row)?.has(path) ?? true
  }
  isCut(row: number, path: string): boolean {
    return this.#facts.get(row)?.cut.has(this.#mapping.indexOf(path)) === true
  }
  asideOf(row: number): readonly AsideCell[] {
    return this.#aside.get(row) ?? []
  }
  sentWith(row: number): object | undefined {
    const facts = this.#facts.get(row)
    if (facts === undefined) return undefined
    const answer = this.#said.get(row)
    return {
      ...{ mark: facts.mark, touched: [...(this.#touched.get(row) ?? [])] },
      ...(answer === undefined ? {} : { answer }),
    }
  }
  say(row: number, said: MovedSaid): void {
    this.#said.set(row, said)
  }
  isSaid(row: number): boolean {
    return this.#said.has(row)
  }
  /** The answer as the page shows it: what the server cannot know of the file is put to it. */
  heard(row: number, answer: RowAnswer): RowAnswer {
    if (!this.#facts.has(row) || answer.is === 'own') return answer
    if (answer.is === 'moved') return this.#copies.has(row) ? { ...answer, isCopy: true } : answer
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
      for (const { code, path } of this.asideOf(row)) if (code === 'emptied') of(path).gone += 1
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
    return !this.#right.has(path) && this.#mixed.get(path)?.has(row) === true
  }
  sayMixed(path: string, isRight: boolean): void {
    if (isRight) this.#right.add(path)
    else this.#right.delete(path)
  }

  sum(): OwnSum | null {
    if (this.#own === null) return null
    let [rows, cells, emptied, known, cut] = [0, 0, 0, 0, 0]
    for (const { isKnown, touched, cut: short } of this.#facts.values()) {
      cut += short.size
      if (isKnown) known += 1
      if (!isKnown || touched.size === 0) continue
      rows += 1
      cells += touched.size
    }
    for (const all of this.#aside.values())
      emptied += all.filter(({ code }) => code === 'emptied').length
    const others = [...this.#numbered].filter((row) => this.#facts.get(row)?.isKnown === true)
    return {
      ...{ day: this.#own.of.day, rows, cells, untouched: this.#untouched },
      ...{ emptied, cut },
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
