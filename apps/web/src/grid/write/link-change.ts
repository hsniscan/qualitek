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
/** What was said of a link in the list last: it is to be there, or it is to go. */
export interface LinkWord extends AddedOne {
  readonly isThere: boolean
}
/** What the person has done in an open list, the newest first; `typed` is as in LinkChange. */
export interface ListDraft {
  readonly said: readonly LinkWord[]
  readonly typed: string
}
export const NOTHING_SAID: ListDraft = { said: [], typed: '' }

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
    ...(typed === '' || removed.some(({ name }) => isNamed(name, typed)) ? [] : [`+ ${typed}`]),
    ...removed.map(({ name }) => `− ${name}`),
  ].join(SEVERAL)

/** The text of a change that says also what the one before it said, of which `text` says nothing itself. */
export function textOfBoth(before: string, text: string): string {
  const nameOf = (part: string): string => foldKey(part.replace(/^[+−-]\s+/u, ''))
  const own = new Set(partsOf(text).map(nameOf))
  const all = [...partsOf(text), ...partsOf(before).filter((part) => !own.has(nameOf(part)))]
  const isIn = (part: string): boolean => part.startsWith('+')
  return [...all.filter(isIn), ...all.filter((part) => !isIn(part))].join(SEVERAL)
}

const isNamed = (name: string | null, text: string): boolean =>
  name !== null && foldKey(name) === foldKey(text)

type NamedOne = Pick<LinkedOne, 'name'> & { readonly id?: string }
/** By its name only for as long as nobody has said whom one of the two means. */
const isOne = ({ id = '', name }: NamedOne, other: NamedOne): boolean =>
  id === '' || (other.id ?? '') === ''
    ? other.name !== null && isNamed(name, other.name)
    : id === other.id

/** The word that holds: they stand with the newest first. Of two with one name nobody can say which was meant to go. */
function wordOf(
  words: ListDraft['said'],
  one: LinkedOne,
  stands: readonly LinkedOne[],
): LinkWord | undefined {
  const word = words.find((other) => isOne(other, one))
  const isUnclear =
    word?.isThere === false &&
    (word.id ?? '') === '' &&
    stands.filter((other) => isOne(other, word)).length > 1
  return isUnclear ? undefined : word
}

/**
 * What is to come and to go as the list is shown now: `stands` is what is linked there, `before` what was typed there
 * and is not saved, and then what was said in the list since. It is asked for whenever something of that has changed:
 * what was on its way when the list was opened may have been refused since.
 */
export function changeNow(
  stands: readonly LinkedOne[],
  before: readonly LinkWord[],
  { said, typed }: ListDraft,
): LinkChange {
  const words = [...said, ...before]
  // Typed in full it is wanted there, whatever an earlier write says of it.
  const all = [...said, ...(typed === '' ? [] : [{ name: typed, isThere: true }]), ...before]
  return {
    added: words.flatMap(({ isThere, ...one }, at) =>
      isThere &&
      words.findIndex((word) => isOne(word, one)) === at &&
      !stands.some((other) => isOne(other, one))
        ? [one]
        : [],
    ),
    removed: stands.flatMap((one) =>
      wordOf(all, one, stands)?.isThere === false ? [{ id: one.id, name: one.name ?? '' }] : [],
    ),
    typed,
  }
}

/**
 * What a change is made of: those that stood there for it. Not one that was said to be there: it seems to stand, and
 * somebody may have taken it out by now.
 */
export const madeOver = (
  stands: readonly LinkedOne[],
  before: readonly LinkWord[],
  { said }: ListDraft,
): readonly StandingLink[] =>
  stands.flatMap((one) =>
    one.id === '' || wordOf([...said, ...before], one, stands)?.isThere === true
      ? []
      : [{ link: '', id: one.id }],
  )

/** A press on a line of the list. Pressed again, nothing was said of it: then it is as it was before. */
export function turned(
  said: ListDraft['said'],
  word: LinkWord,
  stands: readonly LinkedOne[],
  changeOf: (draft: ListDraft) => LinkChange,
): ListDraft['said'] {
  const others = said.filter((one) => !isOne(one, word))
  const { added, removed } = changeOf({ said: others, typed: '' })
  const isIn = (all: readonly NamedOne[]): boolean => all.some((one) => isOne(one, word))
  const isThere = isIn(added) || (isIn(stands) && !isIn(removed))
  return isThere === word.isThere ? others : [word, ...others]
}

/** The server has said whom they mean: from now on they are known by that, whatever the record is called. */
export function knownBy(said: ListDraft['said'], stands: readonly LinkedOne[]): ListDraft['said'] {
  const known = said.map((word) => {
    const { id = '' } = stands.find((one) => isOne(one, word)) ?? {}
    return (word.id ?? '') !== '' || id === '' ? word : { ...word, id }
  })
  return known.every((word, at) => word === said[at]) ? said : known
}

/** What the text said, where only that is left of it. */
export const wordsIn = (text: string): readonly LinkWord[] =>
  partsOf(text).map((part) => ({
    name: part.replace(/^[+−-]\s+/u, ''),
    isThere: !/^[−-]\s/u.test(part),
  }))

/** The same of a write that was not saved: by the ids it was made with, and what stood there then. */
export function wordsOfWrite(
  parts: readonly LookupPart[],
  before: readonly StandingLink[],
): readonly LinkWord[] {
  const [was, meant] = [before, parts].map((all) => new Set(all.map(({ id }) => id)))
  return [
    ...parts.flatMap(({ text, id }) => {
      if (id === undefined) return [{ name: text, isThere: true }]
      return was?.has(id) === true ? [] : [{ name: text, id, isThere: true }]
    }),
    ...before.flatMap(({ id }) =>
      meant?.has(id) === true ? [] : [{ name: '', id, isThere: false }],
    ),
  ]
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
