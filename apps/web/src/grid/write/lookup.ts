import { plainOf, type CellSpot } from './cell-spot.ts'
import { isGiven, type Gives } from './given.ts'
import { listed } from './pending-fate.ts'
import { isLive, type Pending, type PendingCell, type Queue, type Trouble } from './pending.ts'
import type { RefusalCode } from './refusal-text.ts'

// A text that names a record, a company or a person (decision 0024, section 3): only the server knows who is
// meant. Until it has said so the text waits in the queue like a value does, and is as safe there; then it is
// written like any other. Plain data and functions; who asks is in write-store.ts.

/** What the text of a cell is made of: one name, or several where a cell takes several. */
export interface LookupPart {
  readonly text: string
  /** Known: it was chosen from a list, stands in the cell already, or the server has said it. */
  readonly id?: string
  /** Of a company that says whose the record is: whether with it others see the record too. */
  readonly shares?: boolean
  /** Of a link in a new row: what the record gives to the others of the row (given.ts). */
  readonly gives?: Gives
}

export type LookedUp = 'link' | 'party' | 'user'
/** One that this person does not see is answered as one that is not there (decision 0019, section 1). */
export const MISSING: Readonly<Record<LookedUp, RefusalCode>> = {
  link: 'link_not_found',
  party: 'party_unknown',
  user: 'user_unknown',
}
export interface Lookup {
  /** Of the column, as the server is asked. */
  readonly path: string
  readonly of: LookedUp
  readonly parts: readonly LookupPart[]
  /** One of the list was taken: the text is only what was typed to find it, and may be the number of another one. */
  readonly isChosen?: true
}

const cellOf = ({ cells, phase }: Pending): (PendingCell & { readonly look: Lookup }) | null => {
  const [cell] = cells
  return phase === 'lookup' && cell?.look !== undefined ? { ...cell, look: cell.look } : null
}

/** What the record is told to stand on: whatever else is typed there decides which records fit. */
const isGroundOf = ({ within = [] }: CellSpot, { field, item }: CellSpot): boolean =>
  item === undefined && within.includes(field)

/**
 * What a text waits for (section 3): another cell of the row says among which records it is looked for, and
 * that one is not saved. Asked now, the part of the drawing that was there before would be found.
 */
export function holdersOf(queue: Queue, one: Pending): readonly Pending[] {
  const cell = cellOf(one)
  if (cell === null || (cell.spot.within ?? []).length === 0) return []
  return queue.filter(
    (other) =>
      other !== one &&
      other.record === one.record &&
      other.phase !== 'box' &&
      // A row under the table that is still being typed: what is in it is known, and it waits for this one.
      !(other.phase === 'draft' || (other.draft !== undefined && other.request === null)) &&
      (other.cells.some(({ spot }) => isGroundOf(cell.spot, spot)) ||
        // What stands there is known once the undoing has its answer.
        (isLive(other) &&
          other.revert?.brings.some(({ spot }) => isGroundOf(cell.spot, spot)) === true)),
  )
}

/** Those that wait for a cell which will not be saved by itself. */
export const heldUp = (queue: Queue): ReadonlySet<string> =>
  new Set(
    queue
      .filter((one) => holdersOf(queue, one).some(({ phase }) => phase === 'listed'))
      .map(({ id }) => id),
  )

/** The records beside which one is looked for, by the fields of their links. */
export type Beside = Readonly<Record<string, string>>
export const isSameBeside = (one: Beside, other: Beside): boolean => {
  const names = Object.keys(one)
  return (
    names.length === Object.keys(other).length && names.every((name) => one[name] === other[name])
  )
}

/** What the other links of the row point to, by what stands `near` a cell of the spot. */
export function besideOf({
  spot: { within = [] },
  near,
}: Pick<Pending, 'near'> & Pick<PendingCell, 'spot'>): Beside {
  const found = near.flatMap(({ spot, plain }) => {
    const id = spot.item === undefined && within.includes(spot.field) ? idIn(plain) : null
    return id === null ? [] : [[spot.field, id] as const]
  })
  return Object.fromEntries(found)
}
/** The same as far as this text was typed beside them. */
export const groundsOf = ({ cells: [cell], near }: Pending): Beside =>
  cell === undefined ? {} : besideOf({ spot: cell.spot, near })
/** Of a link, as `plainOf` has it; null: nothing is linked, or it is not told. */
export const idIn = (plain: string): string | null =>
  plain.startsWith('"') ? (JSON.parse(plain) as string) : null

const isNamed = ({ id }: LookupPart): boolean => id !== undefined
const isWhole = (
  queue: Queue,
  one: Pending,
  { spot }: PendingCell,
  { id, shares, gives }: LookupPart,
): boolean =>
  id !== undefined &&
  (spot.shares !== true || shares !== undefined) &&
  (gives !== undefined || !isGiven(queue, one, spot))

export interface AskedText {
  /** The write it is of. */
  readonly id: string
  readonly text: string
  readonly with: Readonly<Record<string, string>>
}
export interface LookupQuestion {
  readonly view: string
  readonly path: string
  readonly ones: readonly Pending[]
  /** Of each its unknown parts, in their order. */
  readonly texts: readonly AskedText[]
}

/** As many as the server takes. */
const MOST_TEXTS = 1000

/** What is asked next: all texts of the first column that has any. `typeOf`: the kind of record of a table. */
export function nextQuestion(
  queue: Queue,
  typeOf: (view: string) => string | undefined,
  now: number,
): LookupQuestion | null {
  const ready = queue.filter(
    (one) => cellOf(one) !== null && one.notBefore <= now && holdersOf(queue, one).length === 0,
  )
  const [first] = ready
  const cell = first === undefined ? null : cellOf(first)
  if (first === undefined || cell === null) return null
  const nameOf = ({ spot: { field, item = '' } }: PendingCell, view: string): string =>
    [typeOf(view), field, item].join('|')
  const same = ready.filter((one) => {
    const other = cellOf(one)
    return other !== null && nameOf(other, one.view) === nameOf(cell, first.view)
  })
  const asked = same.map((one) => ({ one, texts: textsOf(one) }))
  // One with more than fits goes alone, and the server says so.
  const upTo = asked.filter(
    (_one, at) =>
      at === 0 ||
      asked.slice(0, at + 1).reduce((sum, { texts }) => sum + texts.length, 0) <= MOST_TEXTS,
  )
  return {
    ...{ view: first.view, path: cell.look.path, ones: upTo.map(({ one }) => one) },
    texts: upTo.flatMap(({ texts }) => texts),
  }
}

const textsOf = (one: Pending): readonly AskedText[] =>
  (cellOf(one)?.look.parts ?? [])
    .filter((part) => !isNamed(part))
    .map(({ text }) => ({ id: one.id, text, with: groundsOf(one) }))

const isSameText = (some: readonly AskedText[], others: readonly AskedText[]): boolean =>
  some.length === others.length && some.every(({ text }, at) => text === others[at]?.text)

export type Said = { readonly id: string; readonly gives: Gives } | { readonly code: RefusalCode }

const change = (queue: Queue, one: Pending, look: Lookup): Queue =>
  queue.map((other) =>
    other === one
      ? { ...one, cells: one.cells.map((cell) => ({ ...withoutTyped(cell, look), look })) }
      : other,
  )

/** Of a change to a list: whoever types a number in full wants it there, also one that an earlier change took out. */
function withoutTyped(cell: PendingCell, { parts }: Lookup): PendingCell {
  const { isChange, links, look: before } = cell
  if (isChange !== true || links === undefined) return cell
  const known = new Set(before?.parts.map(({ id }) => id))
  const typed = new Set(parts.flatMap(({ id }) => (id === undefined || known.has(id) ? [] : [id])))
  return { ...cell, links: links.filter(({ id }) => !typed.has(id)) }
}

const askedAnew = (queue: Queue, one: Pending): Queue =>
  queue.map((other) => (other === one ? withoutSeeking(one) : other))
function withoutSeeking(one: Pending): Pending {
  const { isSoughtAgain, ...rest } = one
  return isSoughtAgain === undefined ? one : rest
}

/**
 * The server has said who is meant. Not told to a text that is no longer there, nor to one beside which
 * something else is typed by now: that is asked anew.
 */
export function named(queue: Queue, { ones, texts }: LookupQuestion, said: readonly Said[]): Queue {
  return ones.reduce((all, asked) => {
    const one = all.find(({ id }) => id === asked.id)
    const cell = one === undefined ? null : cellOf(one)
    if (one === undefined || cell === null || holdersOf(all, one).length > 0) return all
    if (!isSameBeside(groundsOf(one), groundsOf(asked))) return all
    if (!isSameText(textsOf(one), textsOf(asked))) return all
    const own = said.filter((_answer, at) => texts[at]?.id === one.id)
    const wrong = own.find((answer) => 'code' in answer)
    // Asked before the record was there: that it is not says nothing by now.
    if (wrong?.code === MISSING.link && one.isSoughtAgain === true) return askedAnew(all, one)
    if (wrong !== undefined) return listed(all, one, { code: wrong.code })
    const found = own.flatMap((answer) => ('id' in answer ? [answer] : []))
    const unknown = cell.look.parts.filter((part) => !isNamed(part))
    const parts = cell.look.parts.map((part) => {
      const it = found[unknown.indexOf(part)]
      if (isNamed(part) || it === undefined) return part
      return { ...part, id: it.id, ...(cell.spot.gives === undefined ? {} : { gives: it.gives }) }
    })
    return change(all, one, { ...cell.look, parts })
  }, queue)
}

/**
 * Whom the server has not told all of: companies of which it is to be asked whether with them others see the record, and
 * records whose values belong to a new row.
 */
export function unsharedOf(queue: Queue, { ones }: LookupQuestion): readonly string[] {
  const ids = new Set(ones.map(({ id }) => id))
  return queue
    .filter(({ id }) => ids.has(id))
    .flatMap((one) => {
      const cell = cellOf(one)
      if (cell === null) return []
      return cell.look.parts.flatMap((part) =>
        part.id !== undefined && !isWhole(queue, one, cell, part) ? [part.id] : [],
      )
    })
}

export interface SaidOfOne {
  readonly shares: boolean
  readonly gives: Gives
  readonly name: string | undefined
}
export const withShares = (queue: Queue, said: ReadonlyMap<string, SaidOfOne>): Queue =>
  queue.map((one) => {
    const cell = cellOf(one)
    if (cell === null) return one
    const parts = cell.look.parts.map((part) => {
      const known = part.id === undefined ? undefined : said.get(part.id)
      if (known === undefined) return part
      const { shares, gives } = known
      return {
        ...{ ...part, ...(cell.spot.shares === true ? { shares } : {}) },
        ...(cell.spot.gives === undefined ? {} : { gives }),
      }
    })
    // One that was chosen elsewhere has only its id: what it is called has come with the rest.
    const name = cell.look.isChosen === true ? said.get(parts[0]?.id ?? '')?.name : undefined
    const named = cell.shown === undefined && name !== undefined ? { shown: name } : {}
    return {
      ...one,
      cells: one.cells.map((other) => ({ ...other, ...named, look: { ...cell.look, parts } })),
    }
  })

/** With this company others will see the record: the person is asked. */
export const SHARED: Trouble = { code: 'shares_with_all', asks: 'shares' }

/** Of which all is known: from now on it is a value like any other. The same queue when there is none. */
export function settledLookups(queue: Queue): Queue {
  const done = queue.filter((one) => {
    const cell = cellOf(one)
    if (cell === null || !cell.look.parts.every((part) => isWhole(queue, one, cell, part)))
      return false
    return holdersOf(queue, one).length === 0
  })
  return done.reduce((all, one) => {
    const cell = cellOf(one)
    if (cell === null) return all
    const named = new Set(cell.look.parts.flatMap(({ id }) => id ?? []))
    // In the order they stand there: that they were typed in another one is no change.
    const stood = (cell.links ?? []).map(({ id }) => id).filter((id) => named.has(id))
    const ids = [...new Set([...stood, ...named])]
    const value = cell.spot.many === true ? ids : (ids[0] ?? null)
    const next: Pending = {
      ...{ ...one, phase: 'waiting', faults: 0, notBefore: 0 },
      cells: one.cells.map((other) => ({ ...other, value })),
    }
    const isSame = cell.bases.length === 1 && cell.bases[0] === plainOf(value)
    const isShared = cell.look.parts.some(({ shares }) => shares === true) && !isSame
    const queued = all.map((other) => (other === one ? next : other))
    return isShared ? listed(queued, next, SHARED) : queued
  }, queue)
}
