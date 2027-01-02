import type { Label } from '../types.ts'
import { plainOf, spotKey, valueAt, type CellSpot } from './cell-spot.ts'
import { isBegun, isCarriedOnly, isDraft, withBack } from './drafts.ts'
import { namesAnew } from './found-beside.ts'
import { knownIn } from './known-rows.ts'
import { groundsOf, idIn, isSameBeside, MISSING, type Beside } from './lookup.ts'
import { isLookup, lastOf, retried } from './pending-fate.ts'
import { has, isAt, plainIn, type Pending, type Queue } from './pending.ts'
import type { WriteState } from './write-state.ts'

// Numbers of records that the server does not know (decision 0024, section 10). They stay in the list as they are; once
// there is such a record, all that wait for it are looked up again, and the answer of the server puts it into them. What
// a number means hangs on what it was typed beside: SP-03 of one drawing is another part than SP-03 of the next, so a
// row whose drawing is another one by now is left alone. Plain data and functions.

/** Of a list of things that wait: a name the server knows no record of, or none this person sees. */
export const isNotFound = (one: Pending): boolean =>
  one.kind === 'update' &&
  one.phase === 'listed' &&
  one.trouble?.code === MISSING.link &&
  one.cells.length === 1 &&
  isLookup(one)

/** What stands in the field of the row now; null: nobody can say yet. */
function plainNow(
  { queue, rows }: Pick<WriteState, 'queue' | 'rows'>,
  { record, view }: Pending,
  field: string,
): string | null {
  const own = queue.filter((one) => one.record === record && one.phase !== 'box')
  const key = spotKey({ field })
  // Typed and not saved, or an undoing may change it.
  if (own.some((one) => one.kind === 'revert' || (one.kind === 'update' && has(one, record, key))))
    return null
  const opening = own.find(({ kind }) => kind === 'create')
  if (opening !== undefined) return plainOf(opening.cells.find((cell) => isAt(cell, key))?.value)
  const spot: CellSpot = { field, link: true }
  const row = knownIn(rows, record, view)
  return row === undefined || valueAt(row.values, spot) === undefined ? null : plainIn(row, spot)
}

/** What the name would be looked for beside, were it typed now; null: nobody can say yet. */
export function besideNow(state: Pick<WriteState, 'queue' | 'rows'>, one: Pending): Beside | null {
  const within = one.cells[0]?.spot.within ?? []
  const all = within.map((field) => [field, plainNow(state, one, field)] as const)
  const known = all.flatMap(([field, plain]) => (plain === null ? [] : [[field, plain] as const]))
  if (known.length < all.length) return null
  return Object.fromEntries(
    known.flatMap(([field, plain]) => {
      const id = idIn(plain)
      return id === null ? [] : [[field, id] as const]
    }),
  )
}

/**
 * What the person has typed beside a name that was not found, or has undone there, has made it another question: it is
 * asked by itself; so has one that was found, in a row under the table (`sought`: found-beside.ts). What somebody else
 * has changed there is not theirs, and nothing is looked for by that.
 */
export function movedOn(
  before: Queue,
  after: Queue,
): {
  readonly queue: Queue
  readonly ids: readonly string[]
  readonly sought: readonly Pending[]
} {
  const { queue, sought } = namesAnew(after)
  const was = new Map(before.filter(isNotFound).map((one) => [one.id, groundsOf(one)]))
  const ids = queue.flatMap((one) => {
    const then = was.get(one.id)
    const isMoved = then !== undefined && isNotFound(one) && !isSameBeside(then, groundsOf(one))
    return isMoved ? [one.id] : []
  })
  if (ids.length === 0) return { queue, ids, sought }
  const again = { phase: 'lookup', trouble: null, tries: 0, faults: 0, notBefore: 0 } as const
  const next = queue.map((one) => (ids.includes(one.id) ? { ...one, ...again } : one))
  return { ids, sought, queue: next }
}

export interface Seeking {
  /** Of the records of the table. */
  readonly type: string
  readonly spot: CellSpot
  readonly beside: Beside
  /** Whether a text of the cell means the number. */
  readonly isSame: (text: string) => boolean
  /** The person has said which record is meant: nobody is asked. */
  readonly chosen?: { readonly id: string; readonly name: string }
}
export interface SoughtCell {
  readonly record: string
  readonly spot: CellSpot
}
export interface Sought {
  readonly queue: Queue
  /** The writes that go on, in the order of the queue. */
  readonly ids: readonly string[]
  /** All that waited for the number, but rows that nobody has begun; also those that are left alone. */
  readonly cells: readonly SoughtCell[]
}

const isUnbegun = (queue: Queue, one: Pending): boolean => {
  const row = queue.find((other) => other.record === one.record && isDraft(other))
  return row !== undefined && isDraft(row) && isCarriedOnly(one) && !isBegun(queue, row)
}

/**
 * Looks them all up again, behind everything that waits, as if they were typed now; or puts the record into them that
 * the person has chosen. Only where the row still has what the number was typed beside, and what is asked of the
 * others of the row stays as it is: nobody has looked at them.
 */
export function soughtAgain(state: WriteState, asked: Seeking, now: number): Sought {
  const { type, spot, beside, isSame, chosen } = asked
  const waits = state.queue.filter((one) => {
    const [cell] = one.cells
    return (
      (isNotFound(one) || (one.phase === 'lookup' && isLookup(one))) &&
      state.views.get(one.view)?.type === type &&
      one.cells.length === 1 &&
      cell !== undefined &&
      isAt(cell, spotKey(spot)) &&
      cell.look?.isChosen !== true &&
      isSame(cell.text) &&
      isSameBeside(groundsOf(one), beside)
    )
  })
  const isStill = (one: Pending): boolean => {
    const stands = besideNow(state, one)
    return stands !== null && isSameBeside(stands, beside)
  }
  const going = waits.filter(isStill)
  const marked = going.reduce<Queue>(
    (all, { record }) =>
      // Whoever is in the row sees it there, and the row goes once they leave it.
      chosen === undefined || record === state.standing
        ? all
        : withBack(all, record, spot, chosen.id),
    state.queue,
  )
  const queue = going.reduce<Queue>((all, one) => {
    const meant = chosen === undefined ? one : withChosen(one, chosen)
    const next = all.map((other) => (other === one ? meant : other))
    if (one.phase === 'listed') return retried(next, one.id, now, null)
    const again: Pending = { ...meant, at: now, isSoughtAgain: true }
    return next.map((other) => (other === meant ? again : other))
  }, marked)
  return {
    queue,
    ids: going.map(({ id }) => id),
    cells: waits
      .filter((one) => (one.phase === 'listed' || going.includes(one)) && !isUnbegun(queue, one))
      .map(({ record }) => ({ record, spot })),
  }
}

const withChosen = (one: Pending, { id, name }: NonNullable<Seeking['chosen']>): Pending => ({
  ...one,
  cells: one.cells.map((cell) =>
    cell.look === undefined
      ? cell
      : {
          ...cell,
          shown: name,
          look: { ...cell.look, parts: [{ text: cell.text, id }], isChosen: true },
        },
  ),
})

/** What the person typed in the window and is not in the record, since somebody else was faster. */
export interface Unused {
  readonly label: Label
  readonly mine: string
  /** Null: it is empty there; undefined: it is not told. */
  readonly theirs: string | null | undefined
}

/** What is told of a number that was looked up again for all who wait for it. */
export interface Linking {
  readonly id: string
  readonly view: string
  /**
   * `opened` by this person; `stood`: it was there by then; `chosen`: another number was meant; `again`: only looked for
   * once more; `unseen`: opened, and this person does not see it.
   */
  readonly how: 'opened' | 'stood' | 'chosen' | 'again' | 'unseen'
  readonly number: string
  /** What such a record is called. */
  readonly label: Label
  readonly cells: readonly SoughtCell[]
  readonly unused: readonly Unused[]
}
export interface LinkingSeen extends Omit<Linking, 'cells'> {
  /** Rows. */
  readonly linked: number
  readonly left: number
  /** The server has not said everything yet. */
  readonly isOpen: boolean
}

type Became = 'open' | 'left' | 'linked' | 'gone'
/** What has become of one that waited; `gone`: the person has left it. */
function becameOf({ queue, rows, opened }: WriteState, { record, spot }: SoughtCell): Became {
  const key = spotKey(spot)
  const one = lastOf(
    queue.filter(({ kind }) => kind === 'update'),
    record,
    key,
  )
  if (one !== undefined)
    return one.phase === 'lookup' ? 'open' : one.phase === 'listed' ? 'left' : 'linked'
  const row = queue.find((other) => other.kind === 'create' && other.record === record)
  if (row !== undefined) {
    const cell = row.cells.find((other) => isAt(other, key))
    return plainOf(cell?.value) === '' ? 'gone' : 'linked'
  }
  const isRecord =
    opened.some((other) => other.record === record) ||
    [...rows.values()].some(({ id }) => id === record)
  return isRecord ? 'linked' : 'gone'
}

export function linkingSeen(state: WriteState): LinkingSeen | null {
  const { linking } = state
  if (linking === null) return null
  const { cells, ...said } = linking
  const became = cells.map((cell) => becameOf(state, cell))
  const count = (what: Became): number => became.filter((one) => one === what).length
  return {
    ...said,
    ...{ linked: count('linked'), left: count('left'), isOpen: count('open') > 0 },
  }
}
