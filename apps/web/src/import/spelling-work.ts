import { foldKey } from '@qualitek/engine/records'
import { canTake } from '../grid/paste/headings.ts'
import type { CellOption, CellRule, Label } from '../grid/write/cell-rule.ts'
import { visible } from '../grid/write/read-cell.ts'
import type { FileCell } from './file-cell.ts'
import type { ImportTarget } from './targets.ts'

// Texts of a file that are no option of the list of their column (decision 0034 §6): "R" under a result. Nobody guesses
// which option is meant: the person says it once for each list, or that the text stays as it is, and the next file is
// not asked about it. It lives in the Worker, inside SheetWork, and knows no option by name.

/** `to`: the option; null: the text stays as it stands in the file, and is shown red. */
export interface SpellingSaid {
  readonly to: string | null
}
/** What is kept of it, for each column that has the list. */
export interface SpellingAnswer extends SpellingSaid {
  readonly path: string
  readonly text: string
}
export interface SpellingView {
  readonly id: string
  /** As the first cell has it. */
  readonly text: string
  /** How many cells have it, in all columns of the list. */
  readonly cells: number
  /** Null: it is open. */
  readonly said: SpellingSaid | null
  /** It was answered in an earlier upload, and not since. */
  readonly isKnown: boolean
}
/** The texts of all columns with one list: what is said of one holds for all of them. */
export interface SpellingList {
  readonly paths: readonly string[]
  /** Those that can be chosen. */
  readonly options: readonly { readonly id: string; readonly label: Label }[]
  readonly asked: readonly SpellingView[]
}
export interface SpellingsView {
  readonly lists: readonly SpellingList[]
  /**
   * Columns with so many of them that the column is likely the wrong one: nothing is asked, it is said, and all of these
   * texts stay as they are, also one that was answered for another column. `texts`: how many they are.
   */
  readonly misfits: readonly { readonly path: string; readonly texts: number }[]
}

/** More new texts than this in one column are not asked about one by one. */
export const SPELLINGS_ASKED = 20
const ASKED_CODES: ReadonlySet<string> = new Set([
  ...['unknown_option', 'inactive_option', 'ambiguous_option'],
])

/** A cell that may hold several options says no single one. */
export const hasSpellings = ({ type, many, options = [] }: CellRule): boolean =>
  type === 'choice' && many !== true && options.some(({ active }) => active)
export const openSpellings = ({ lists }: SpellingsView): readonly SpellingView[] =>
  lists.flatMap(({ asked }) => asked.filter(({ said }) => said === null))
/** What the person has not answered in an earlier upload. */
export const newSpellings = ({ lists }: SpellingsView): readonly SpellingView[] =>
  lists.flatMap(({ asked }) => asked.filter(({ said, isKnown }) => said === null || !isKnown))

interface List {
  readonly at: number
  readonly options: readonly CellOption[]
  /** Every column of the table with this list, also those the file does not have. */
  readonly paths: readonly string[]
}
interface Asked {
  readonly id: string
  readonly text: string
  cells: number
  readonly paths: Set<string>
  readonly before: SpellingSaid | null
}
export interface SpelledColumn {
  readonly path: string
  readonly cells: Iterable<{ readonly cell: FileCell; readonly text: string }>
}

const isAsked = (cell: FileCell): boolean => cell.kind === 'problem' && ASKED_CODES.has(cell.code)

export class SpellingWork {
  readonly #lists: readonly List[]
  readonly #byPath: ReadonlyMap<string, List>
  readonly #before: (paths: readonly string[], text: string) => SpellingSaid | null
  #asked = new Map<string, Asked>()
  #misfits: SpellingsView['misfits'] = []
  readonly #said = new Map<string, SpellingSaid>()

  /** `before`: what was said of the text in an earlier upload, of any of these columns. */
  constructor(
    targets: readonly ImportTarget[],
    before: (paths: readonly string[], text: string) => SpellingSaid | null,
  ) {
    const own = targets.filter((target) => canTake(target) && hasSpellings(target.rule))
    // The columns of one list have the very same options.
    this.#lists = [...Map.groupBy(own, ({ rule }) => rule.options)].map(
      ([options = [], all], at) => ({
        ...{ at, options, paths: all.map(({ path }) => path) },
      }),
    )
    this.#byPath = new Map(
      this.#lists.flatMap((list) => list.paths.map((path) => [path, list] as const)),
    )
    this.#before = before
  }

  #idOf({ at }: List, text: string): string {
    return `${String(at)} ${foldKey(visible(text))}`
  }
  /** An option that is gone or turned off since is no answer. */
  #stillOpen(list: List, said: SpellingSaid | null): SpellingSaid | null {
    if (said === null || said.to === null) return said
    return list.options.some(({ id, active }) => active && id === said.to) ? said : null
  }

  /** Another sheet: nothing that was said holds. */
  forget(): void {
    this.#said.clear()
    this.#asked.clear()
    this.#misfits = []
  }

  /** The cells as they are read without any of the answers. */
  collect(columns: readonly SpelledColumn[]): void {
    this.#asked = new Map()
    const misfits: { path: string; texts: number }[] = []
    for (const { path, cells } of columns) {
      const list = this.#byPath.get(path)
      if (list === undefined) continue
      const own = new Map<string, { text: string; cells: number }>()
      for (const { cell, text } of cells) {
        if (!isAsked(cell)) continue
        const id = this.#idOf(list, text)
        const one = own.get(id) ?? { text: visible(text), cells: 0 }
        one.cells += 1
        own.set(id, one)
      }
      const found = [...own].map(([id, one]): Asked => {
        const before = this.#stillOpen(list, this.#before(list.paths, one.text))
        return { ...one, id, before, paths: new Set() }
      })
      const fresh = found.filter(({ before }) => before === null).length
      if (fresh > SPELLINGS_ASKED) {
        misfits.push({ path, texts: found.length })
        continue
      }
      for (const one of found) {
        const asked = this.#asked.get(one.id) ?? { ...one, cells: 0 }
        asked.cells += one.cells
        asked.paths.add(path)
        this.#asked.set(one.id, asked)
      }
    }
    this.#misfits = misfits
  }

  #saidOf({ id, before }: Asked): SpellingSaid | null {
    return this.#said.get(id) ?? before
  }
  view(): SpellingsView {
    const lists = this.#lists.flatMap((list): SpellingList[] => {
      const own = this.#of(list)
      if (own.length === 0) return []
      const paths = new Set(own.flatMap((one) => [...one.paths]))
      return [
        {
          paths: list.paths.filter((path) => paths.has(path)),
          options: list.options.flatMap(({ id, label, active }) => (active ? [{ id, label }] : [])),
          asked: own.map((one) => ({
            ...{ id: one.id, text: one.text, cells: one.cells, said: this.#saidOf(one) },
            isKnown: one.before !== null && !this.#said.has(one.id),
          })),
        },
      ]
    })
    return { lists, misfits: this.#misfits }
  }
  #of({ at }: List): readonly Asked[] {
    return [...this.#asked.values()].filter(({ id }) => id.startsWith(`${String(at)} `))
  }

  /** Whether the cells say something else now. */
  say(id: string, { to }: SpellingSaid): boolean {
    const asked = this.#asked.get(id)
    const list = this.#lists.find((one) => id.startsWith(`${String(one.at)} `))
    if (asked === undefined || list === undefined || this.#stillOpen(list, { to }) === null)
      return false
    const before = this.#saidOf(asked)
    this.#said.set(id, { to })
    return before === null || before.to !== to
  }

  /** Which option a text was said to mean in the column, whether it stands there or not; null: none. */
  meant(path: string, text: string): string | null {
    const list = this.#byPath.get(path)
    if (list === undefined) return null
    const said =
      this.#said.get(this.#idOf(list, text)) ??
      this.#stillOpen(list, this.#before(list.paths, visible(text)))
    return said?.to ?? null
  }

  /** The cell with what was said of its text; as it was where nothing was. */
  read(path: string, cell: FileCell, text: string): FileCell {
    if (!isAsked(cell) || this.#misfits.some((one) => one.path === path)) return cell
    const list = this.#byPath.get(path)
    const asked = list && this.#asked.get(this.#idOf(list, text))
    const to = asked && this.#saidOf(asked)?.to
    return typeof to === 'string' ? { kind: 'value', value: to } : cell
  }

  /** For every column with the list: what the next file has in another one of them was answered as well. */
  answers(): readonly SpellingAnswer[] {
    return this.#lists.flatMap((list) =>
      this.#of(list).flatMap((one) => {
        const said = this.#saidOf(one)
        return said === null
          ? []
          : list.paths.map((path) => ({ path, text: one.text, to: said.to }))
      }),
    )
  }
}
