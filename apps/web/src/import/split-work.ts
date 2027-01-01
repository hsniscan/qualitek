import { foldKey } from '@qualitek/engine/records'
import { visible } from '../grid/write/read-cell.ts'
import type { FileCell } from './file-cell.ts'
import type { ImportTarget } from './targets.ts'

// One cell that names several records (decision 0034 §4): `K-014 / K-027` in one place of a link that has places. It is
// asked once for a file, and the parts go to places of the same group that are empty in the same row of the file: what
// the program has there does not count, or the same file would say something else the second time. It lives in the
// Worker, inside SheetWork, and knows no type by name.

/** Each to a place of its own, or the text as one number. */
export type SplitSaid = 'apart' | 'whole'
/**
 * `numbers`: every part looks like the first one. `A/014` has a part without a digit and `K-14/15` one without the letters
 * of the first: the one is likely a single number, the other is short for something, and neither is taken apart unasked.
 */
type Kind = 'numbers' | 'other'

export interface SplitAnswer {
  /** The link, without a place. */
  readonly path: string
  readonly kind: string
  readonly said: SplitSaid
}
export interface SplitView {
  readonly id: string
  readonly path: string
  readonly cells: number
  readonly example: string
  readonly said: SplitSaid
}
/** What this has to know of a cell; it is given back with the same other things in it. */
export interface SplitCell {
  readonly column: { readonly path: string }
  readonly cell: FileCell
  readonly text: string
}
export interface SplitRow {
  readonly index: number
  /** As the file has them. */
  readonly cells: readonly SplitCell[]
  /** Whether the server found something, or several things, under the text of the cell. */
  readonly isFound: (path: string) => boolean
}

/** `keepers[1]` is a place of the link `keepers`. */
export const linkPath = (path: string): string => path.replace(/\[\d+\]$/u, '')
export const partsOf = (text: string): readonly string[] =>
  text
    .split(/[/,;+&\r\n]/u)
    .map((part) => visible(part).trim())
    .filter((part) => part !== '')
const haveDigits = (parts: readonly string[]): boolean => parts.every((part) => /\d/u.test(part))
const beginsWithLetter = (part: string): boolean => /^[^\p{L}\p{N}]*\p{L}/u.test(part)
function kindOf(parts: readonly string[]): Kind {
  const isOneForm = new Set(parts.map(beginsWithLetter)).size === 1
  return haveDigits(parts) && isOneForm ? 'numbers' : 'other'
}
/** One that is written twice in a cell goes to one place. */
const unlike = (parts: readonly string[]): readonly string[] =>
  parts.filter((part, at) => parts.findIndex((one) => foldKey(one) === foldKey(part)) === at)
export function saysSeveral(path: string, text: string): boolean {
  const parts = partsOf(text)
  return path !== linkPath(path) && parts.length > 1 && haveDigits(parts)
}

interface Asked {
  readonly path: string
  readonly kind: Kind
  readonly rows: Set<number>
  readonly example: string
  cells: number
}
const nameOf = ({ column, text }: SplitCell): string =>
  JSON.stringify([linkPath(column.path), foldKey(visible(text))])

export class SplitWork {
  /** The places of each group, in their order. */
  readonly #groups: readonly (readonly ImportTarget[])[]
  readonly #before: (path: string, kind: string) => SplitSaid | null
  /** Texts the program has no record for: only these are ever taken apart. */
  readonly #unknown = new Set<string>()
  #asked = new Map<string, Asked>()
  readonly #said = new Map<string, SplitSaid>()
  /** The person has gone on from these. */
  readonly #agreed = new Set<string>()

  /** `before`: what was said of such cells in an earlier upload. */
  constructor(
    targets: readonly ImportTarget[],
    before: (path: string, kind: string) => SplitSaid | null,
  ) {
    const places = targets.filter(
      ({ spot, rule }) => rule.type === 'link' && spot?.slot !== undefined,
    )
    const groupOf = ({ path, uppers }: ImportTarget): string =>
      JSON.stringify([linkPath(path), ...[...uppers].toSorted()])
    this.#groups = [...Map.groupBy(places, groupOf).values()].map((group) =>
      group.toSorted((a, b) => (a.spot?.slot ?? 0) - (b.spot?.slot ?? 0)),
    )
    this.#before = before
  }

  /** The columns are other ones. */
  forget(): void {
    this.#unknown.clear()
    this.#asked.clear()
    this.#said.clear()
    this.#agreed.clear()
  }

  #saidOf(path: string, kind: Kind): SplitSaid {
    const said = this.#said.get(`${path} ${kind}`) ?? this.#before(path, kind)
    return said ?? (kind === 'numbers' ? 'apart' : 'whole')
  }
  #groupOf(path: string): readonly ImportTarget[] | undefined {
    return this.#groups.find((group) => group.some((one) => one.path === path))
  }
  /** Null: the cell is no place, or it names one. */
  #parts({ column, cell, text }: SplitCell): readonly string[] | null {
    // Several lines are no text of a link: they were never asked about, and no number has them.
    const isText = cell.kind === 'lookup' || (cell.kind === 'problem' && /[\r\n]/u.test(text))
    if (!isText || this.#groupOf(column.path) === undefined) return null
    const parts = partsOf(text)
    return parts.length > 1 ? parts : null
  }

  /**
   * Every row has its answer. `rows`: these are asked about once more, as cells of theirs are taken apart now. `isNews`:
   * nobody has answered what is asked of them.
   */
  collect(rows: Iterable<SplitRow>): {
    readonly rows: readonly number[]
    readonly isNews: boolean
  } {
    this.#asked = new Map()
    const again = new Set<number>()
    const fresh = new Set<string>()
    for (const { index, cells, isFound } of rows)
      for (const one of cells) {
        const parts = this.#parts(one)
        if (parts === null) continue
        const isNew = !this.#unknown.has(nameOf(one))
        if (isNew && one.cell.kind === 'lookup' && isFound(one.column.path)) continue
        if (isNew) fresh.add(nameOf(one))
        const [path, kind] = [linkPath(one.column.path), kindOf(parts)]
        const id = `${path} ${kind}`
        const asked = this.#asked.get(id) ?? {
          ...{ path, kind, rows: new Set<number>(), cells: 0, example: visible(one.text) },
        }
        asked.cells += 1
        asked.rows.add(index)
        this.#asked.set(id, asked)
        if (isNew && this.#saidOf(path, kind) === 'apart') again.add(index)
      }
    for (const name of fresh) this.#unknown.add(name)
    const isNews = [...this.#asked].some(
      ([id, { path, kind }]) => !this.#agreed.has(id) && this.#before(path, kind) === null,
    )
    return { rows: [...again], isNews }
  }

  view(): readonly SplitView[] {
    return [...this.#asked].map(([id, { path, kind, cells, example }]) => ({
      ...{ id, path, cells, example, said: this.#saidOf(path, kind) },
    }))
  }
  /** The rows it changes. */
  say(id: string, said: SplitSaid): readonly number[] {
    const asked = this.#asked.get(id)
    if (asked === undefined) return []
    const isOther = this.#saidOf(asked.path, asked.kind) !== said
    this.#said.set(id, said)
    return isOther ? [...asked.rows] : []
  }
  /** Going on is the answer to what is only suggested. */
  confirm(): void {
    for (const [id, { path, kind }] of this.#asked) {
      this.#said.set(id, this.#saidOf(path, kind))
      this.#agreed.add(id)
    }
  }
  /** Of this file and of the ones before: what is kept for the next one. */
  answers(): readonly SplitAnswer[] {
    const paths = new Set(this.#groups.flatMap((group) => group.map(({ path }) => linkPath(path))))
    return [...paths].flatMap((path) =>
      (['numbers', 'other'] as const).flatMap((kind): SplitAnswer[] => {
        const said = this.#said.get(`${path} ${kind}`) ?? this.#before(path, kind)
        return said === null ? [] : [{ path, kind, said }]
      }),
    )
  }

  /** The cells of a row with those taken apart; what has no room stays where it is, whole, and is not written. */
  spread<Cell extends SplitCell>(
    cells: readonly Cell[],
    placed: (cell: Cell, target: ImportTarget) => Cell,
  ): readonly Cell[] {
    if (this.#unknown.size === 0) return cells
    let all = [...cells]
    for (const one of cells) {
      const whole = this.#parts(one)
      if (whole === null || !this.#unknown.has(nameOf(one))) continue
      const { path } = one.column
      if (this.#saidOf(linkPath(path), kindOf(whole)) !== 'apart') continue
      const parts = unlike(whole)
      const taken = new Set(all.map(({ column }) => column.path))
      const group = this.#groupOf(path) ?? []
      const own = group.findIndex((target) => target.path === path)
      // Its own place first, then those behind it, then those before it.
      const free = [...group.slice(own), ...group.slice(0, own)].filter(
        (target) => target.path === path || !taken.has(target.path),
      )
      const instead = free.slice(0, parts.length).map((target, i): Cell => {
        const text = parts[i] ?? ''
        return { ...placed(one, target), cell: { kind: 'lookup', text }, text }
      })
      const noRoom: Cell = { ...one, cell: { kind: 'problem', code: 'no_room' } }
      all = all.flatMap((cell) =>
        cell !== one ? [cell] : parts.length > free.length ? [noRoom] : instead,
      )
    }
    return all
  }
}
