import type { ColumnPlaces, PlacesAsked, TableDesign } from '../api/views-client.ts'
import { wrongName } from './column-draft.ts'
import { looks } from './option-draft.ts'

// Other places for a link, before they are asked for (decision 0031, "6b-5'in tarifi", Parça C). Plain data and
// functions. A place is known by its number, never by where it stands in the list: only what somebody has changed is
// sent, by that number. The server checks all of it again.

export type LinkPlace = ColumnPlaces['items'][number]
type Text = LinkPlace['label']
/** A text of the project in the language of the person. */
export type TextOf = (text: Text | null) => string

/** What stands in the boxes of a place; left out: it is as it was. */
export interface PlaceNames {
  readonly group?: string
  readonly label?: string
}
export interface NewPlace {
  /** Of the row alone. */
  readonly id: string
  readonly group: string
  readonly label: string
  /** What it is to stand to the right of; null: they have not chosen, and it goes with its heading. */
  readonly after: string | null
}
export interface PlacesDraft {
  readonly names: Readonly<Record<number, PlaceNames>>
  readonly added: readonly NewPlace[]
  /** The number of the one that is to go; null: none. */
  readonly removed: number | null
}
export const NO_PLACES: PlacesDraft = { names: {}, added: [], removed: null }

/** What is needed of the page: the places as they are, the columns from the left, and what one can stand beside. */
export interface PlacesNow {
  readonly field: string
  readonly items: readonly LinkPlace[]
  /** The paths of the table, as everybody has them. */
  readonly columns: readonly string[]
  readonly beside: TableDesign['places']
}

const pathOf = (field: string, place: number): string => `${field}[${String(place)}]`
/** Of those that were added: a new place gets the next number (the server's `planEditPlaces`). */
export function newPaths(
  { field, added }: Pick<PlacesAsked, 'added'> & { readonly field: string },
  items: readonly LinkPlace[],
): readonly string[] {
  const first = Math.max(-1, ...items.map(({ place }) => place)) + 1
  return added.map((_, i) => pathOf(field, first + i))
}
/** From the left, as the table has them; those it does not show behind, by their number. */
export function inTable({ field, items, columns }: PlacesNow): readonly LinkPlace[] {
  const at = ({ place }: LinkPlace): number => {
    const i = columns.indexOf(pathOf(field, place))
    return i === -1 ? columns.length + place : i
  }
  return items.toSorted((one, other) => at(one) - at(other))
}

/** What stands in the two boxes of a place. */
export const namesOf = (
  { names }: PlacesDraft,
  { place, group, label }: LinkPlace,
  textOf: TextOf,
): Required<PlaceNames> => ({
  group: names[place]?.group ?? textOf(group),
  label: names[place]?.label ?? textOf(label),
})

/** What is typed back to what it was is no change any more, and is not sent. */
export function withPlaceName(
  draft: PlacesDraft,
  item: LinkPlace,
  part: keyof PlaceNames,
  text: string,
  textOf: TextOf,
): PlacesDraft {
  const other = part === 'group' ? 'label' : 'group'
  const kept = draft.names[item.place]?.[other]
  const rest: PlaceNames = kept === undefined ? {} : { [other]: kept }
  const own: PlaceNames = text === textOf(item[part]) ? rest : { ...rest, [part]: text }
  const others = Object.entries(draft.names).filter(([place]) => Number(place) !== item.place)
  const names = Object.fromEntries(others) as Record<number, PlaceNames>
  return {
    ...draft,
    names: Object.keys(own).length === 0 ? names : { ...names, [item.place]: own },
  }
}

/** The only place that can go, if nothing was ever written there and nothing names it; null: none can. */
export function removable(items: readonly LinkPlace[]): LinkPlace | null {
  const last = items.reduce<LinkPlace | null>(
    (one, other) => (one !== null && one.place > other.place ? one : other),
    null,
  )
  return last === null || items.length < 2 || last.isWritten || last.keptBy.length > 0 ? null : last
}

/** Where a new place comes to stand: where they said, or beside the last one under the same heading, or beside the last. */
export function placeOfNew(
  draft: PlacesDraft,
  one: NewPlace,
  now: PlacesNow,
  textOf: TextOf,
): string {
  if (one.after !== null) return one.after
  const canBe = (path: string): boolean => now.beside.some(({ after }) => after === path)
  const shown = inTable(now)
    .map((item) => ({ path: pathOf(now.field, item.place), ...namesOf(draft, item, textOf) }))
    .filter(({ path }) => canBe(path))
  const isUnder = (group: string): boolean =>
    one.group.trim() !== '' && looks(group) === looks(one.group)
  const same = shown.findLast(({ group }) => isUnder(group))
  if (same !== undefined) return same.path
  // Under the heading of another new one: the server puts them in the order they are sent.
  const before = draft.added.slice(0, draft.added.indexOf(one))
  const first = before.find(({ group }) => isUnder(group))
  if (first !== undefined) return placeOfNew(draft, first, now, textOf)
  return shown.at(-1)?.path ?? now.beside.at(-1)?.after ?? ''
}

/** Rows somebody has added and not written in are none. */
export const newPlaces = ({ added }: PlacesDraft): readonly NewPlace[] =>
  added.filter(({ group, label }) => `${group}${label}`.trim() !== '')

/** What is sent, by number: the same draft is the same request. */
export function askedPlaces(draft: PlacesDraft, now: PlacesNow, textOf: TextOf): PlacesAsked {
  return {
    names: now.items.flatMap((item) => {
      const typed = draft.names[item.place]
      if (typed === undefined || item.place === draft.removed) return []
      const part = (one: keyof PlaceNames): PlaceNames => {
        const text = typed[one]?.trim()
        return text === undefined || text === textOf(item[one]).trim() ? {} : { [one]: text }
      }
      const changed = { ...part('group'), ...part('label') }
      return Object.keys(changed).length === 0 ? [] : [{ place: item.place, ...changed }]
    }),
    added: newPlaces(draft).map((one) => ({
      group: one.group.trim(),
      label: one.label.trim(),
      after: placeOfNew(draft, one, now, textOf),
    })),
    removesLast: draft.removed !== null,
  }
}
export const isNoPlace = ({ names, added, removesLast }: PlacesAsked): boolean =>
  names.length + added.length === 0 && !removesLast

export type PlaceRule = 'empty' | 'long' | 'unseen' | 'taken'
export interface PlaceWrong {
  /** The row: the number of a place, or the id of a new one. */
  readonly row: string
  readonly part: keyof PlaceNames
  readonly rule: PlaceRule
}
/** The first thing that is wrong with what was typed, from the top. */
export function wrongInPlaces(draft: PlacesDraft, now: PlacesNow): PlaceWrong | null {
  const typed = [
    ...inTable(now).flatMap(({ place }) => {
      const names = draft.names[place]
      return names === undefined || place === draft.removed ? [] : [{ row: String(place), names }]
    }),
    ...newPlaces(draft).map(({ id, group, label }) => ({ row: id, names: { group, label } })),
  ]
  for (const { row, names } of typed)
    for (const part of ['group', 'label'] as const) {
      const text = names[part]
      // A place needs no heading over it.
      if (text === undefined || (part === 'group' && text.trim() === '')) continue
      const rule = wrongName(text)?.rule
      if (rule === 'empty' || rule === 'long' || rule === 'unseen') return { row, part, rule }
    }
  return null
}

const isSameText = (one: Text, other: Text | undefined): boolean =>
  other !== undefined &&
  Object.keys({ ...one, ...other }).every((language) => one[language] === other[language])

/** The same on the places as they are by now; `lost`: what those were called of which something is not done any more. */
export function carriedPlaces(
  draft: PlacesDraft,
  was: readonly LinkPlace[],
  now: readonly LinkPlace[],
  textOf: TextOf,
): { readonly draft: PlacesDraft; readonly lost: readonly string[] } {
  const known = new Map(was.map(({ place, name }) => [place, name]))
  // One that went and came back under another name is another place, though its number is the same.
  const isThere = (place: number): boolean =>
    now.some((item) => item.place === place && isSameText(item.name, known.get(place)))
  const canGo =
    draft.removed === null || (removable(now)?.place === draft.removed && isThere(draft.removed))
  const names = Object.fromEntries(
    Object.entries(draft.names).filter(([place]) => isThere(Number(place))),
  ) as Record<number, PlaceNames>
  const lost = was.filter(
    ({ place }) =>
      (draft.names[place] !== undefined && !isThere(place)) || (!canGo && place === draft.removed),
  )
  return {
    draft: { ...draft, names, removed: canGo ? draft.removed : null },
    lost: lost.map(({ name }) => textOf(name)),
  }
}
