import { foldKey } from '@qualitek/engine/records'
import { partsOf, SEVERAL } from './cell-names.ts'
import type { CellSpot, StandingLink } from './cell-spot.ts'
import { valueAt } from './cell-spot.ts'
import type { LookupPart } from './lookup.ts'

// A cell with more links than a box takes (decision 0032, "Parça T"): the person never types the whole of it, only what
// comes and what goes. Told in one line that is "+ W-030; − W-002", and that line is the text the queue keeps.

/** A record that is linked there, by name; null: records of its type have none that can be told. */
export interface LinkedOne {
  readonly id: string
  readonly name: string | null
}
/** `id` left out: it was typed, and the server is to say whom it means. */
export interface AddedOne {
  readonly name: string
  readonly id?: string
}
export interface LinkChange {
  readonly added: readonly AddedOne[]
  readonly removed: readonly { readonly id: string; readonly name: string }[]
  /** Still in the box, and nothing has been done with it: it is meant to be added. */
  readonly typed: string
}
export const NO_CHANGE: LinkChange = { added: [], removed: [], typed: '' }

/** One that is itself still being looked up has only its name: of several of them none has an id. */
export const nameKey = ({
  id = '',
  name,
}: {
  readonly id?: string
  readonly name: string | null
}): string => (id === '' ? `+${name ?? ''}` : id)

const textIn = (one: Readonly<Record<string, unknown>>, name: string): string | null =>
  typeof one[name] === 'string' ? one[name] : null

/** All that this person sees there, also what has no name: what is not told of is not to go by that. */
export function linkedAt(
  values: Readonly<Record<string, unknown>>,
  spot: CellSpot,
): readonly LinkedOne[] {
  const items = (valueAt(values, spot) as { readonly items?: unknown } | null | undefined)?.items
  if (!Array.isArray(items)) return []
  return (items as readonly Readonly<Record<string, unknown>>[]).flatMap((one) => {
    const id = textIn(one, 'id')
    return id === null ? [] : [{ id, name: textIn(one, 'label') ?? textIn(one, 'key') }]
  })
}

export const changeText = ({ added, removed, typed }: LinkChange): string =>
  [
    ...added.map(({ name }) => `+ ${name}`),
    ...(typed === '' ? [] : [`+ ${typed}`]),
    ...removed.map(({ name }) => `− ${name}`),
  ].join(SEVERAL)

const isNamed = (name: string | null, text: string): boolean =>
  name !== null && foldKey(name) === foldKey(text)

/** What the text said, where only that is left of it. Of two with one name nobody can say which was meant to go. */
export function changeIn(text: string, stands: readonly LinkedOne[]): LinkChange {
  const parts = partsOf(text).map((part) => ({
    isOut: /^[−-]\s/u.test(part),
    name: part.replace(/^[+−-]\s+/u, ''),
  }))
  return {
    added: parts.flatMap(({ isOut, name }) =>
      isOut || stands.some((one) => isNamed(one.name, name)) ? [] : [{ name }],
    ),
    removed: parts.flatMap(({ isOut, name }) => {
      const [only, ...others] = isOut ? stands.filter((one) => isNamed(one.name, name)) : []
      return only === undefined || others.length > 0 ? [] : [{ id: only.id, name }]
    }),
    typed: '',
  }
}

/** The same of a write that was not saved: by the ids it was made with, and what stood there then. */
export function changeOfWrite(
  parts: readonly LookupPart[],
  before: readonly StandingLink[],
  stands: readonly LinkedOne[],
): LinkChange {
  const [there, was] = [stands, before].map((all) => new Set(all.map(({ id }) => id)))
  const meant = new Set(parts.map(({ id }) => id))
  return {
    added: parts.flatMap(({ text, id }) => {
      if (id === undefined) return [{ name: text }]
      return was?.has(id) === true || there?.has(id) === true ? [] : [{ name: text, id }]
    }),
    removed: stands.flatMap(({ id, name }) =>
      was?.has(id) === true && !meant.has(id) ? [{ id, name: name ?? '' }] : [],
    ),
    typed: '',
  }
}

/** Whom the cell names once the change is made; null: nothing changes, unless that `isSaid` too. */
export function partsAfter(
  { added, removed, typed }: LinkChange,
  stands: readonly LinkedOne[],
  isSaid = false,
): readonly LookupPart[] | null {
  const there = new Set(stands.map(({ id }) => id))
  const out = new Set(removed.map(nameKey))
  const isKnown = [...stands, ...added].some(({ name }) => isNamed(name, typed))
  const come = [...added, ...(typed === '' || isKnown ? [] : [{ name: typed }])].filter(
    (one: AddedOne) => one.id === undefined || !there.has(one.id),
  )
  const stay = stands.filter((one) => !out.has(nameKey(one)))
  if (!isSaid && come.length === 0 && stay.length === stands.length) return null
  return [
    ...stay.map(({ id, name }) => ({ text: name ?? '', ...(id === '' ? {} : { id }) })),
    ...come.map(({ name, id }) => ({ text: name, ...(id === undefined ? {} : { id }) })),
  ]
}
