import { isBlankText } from '../grid/paste/clipboard.ts'
import { meansNothing } from '../grid/paste/sheet-fault.ts'
import { shownText } from './file-cell.ts'
import type { ImportEntry } from './entry.ts'
import type { SheetRow } from './read/contract.ts'
import type { ImportTarget } from './targets.ts'

// A link of the number the file has no column for, or an empty one, and the link whose number is written for it
// (decision 0034 §4). Which links that is, the entry says. A single empty cell is no matter of this: it is asked about.

export interface StandIn {
  /** The link the file does not say. */
  readonly holder: string
  readonly by: string
}
type Mapping = readonly (string | null)[]

export function standInsOf(
  { standIn = {} }: ImportEntry,
  mapping: Mapping,
  rows: readonly SheetRow[],
  targets: readonly ImportTarget[],
): readonly StandIn[] {
  const isSaid = (path: string): boolean => {
    const at = mapping.indexOf(path)
    const rule = targets.find((one) => one.path === path)?.rule
    if (at === -1 || rule === undefined) return false
    return rows.some(({ cells }) => {
      const text = shownText(cells[at])
      return !isBlankText(text) && !meansNothing(text, rule)
    })
  }
  return Object.entries(standIn).flatMap(([holder, by]) =>
    isSaid(by) && !isSaid(holder) && targets.some(({ path }) => path === holder)
      ? [{ holder, by }]
      : [],
  )
}

/** The columns with those that stand in at the end: each holder is read a second time from the column that says it. */
export function mappedWith(
  mapping: Mapping,
  standIns: readonly StandIn[],
): { readonly mapping: Mapping; readonly columnOf: (at: number) => number } {
  const holders = new Set<string | null>(standIns.map(({ holder }) => holder))
  return {
    mapping: [
      ...mapping.map((path) => (holders.has(path) ? null : path)),
      ...standIns.map(({ holder }) => holder),
    ],
    columnOf: (at) => {
      const one = standIns[at - mapping.length]
      return one === undefined ? at : mapping.indexOf(one.by)
    },
  }
}

/** `standIn` of a CompareRequest: the server takes it only as the definition has it. */
export const standInAsked = (
  { standIn = {} }: ImportEntry,
  standIns: readonly StandIn[],
): Readonly<Record<string, string>> =>
  standIns.length === Object.keys(standIn).length ? standIn : {}

/** Where the server puts the one in place of the other by itself, the cell is left out: only then it knows why. */
export function cellsAsked(
  cells: Readonly<Record<string, unknown>>,
  asked: Readonly<Record<string, string>>,
): Readonly<Record<string, unknown>> {
  const isText = (path: string): boolean => {
    const cell = cells[path]
    return typeof cell === 'object' && cell !== null && 'ref' in cell
  }
  return Object.fromEntries(
    Object.entries(cells).filter(([path]) => {
      const by = asked[path]
      return by === undefined || !isText(path) || !isText(by)
    }),
  )
}
