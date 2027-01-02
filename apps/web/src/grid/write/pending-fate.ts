import { pathOf, textAt } from '../marks/marks.ts'
import { linksAt, plainOf, spotKey, valueAt, type CellSpot } from './cell-spot.ts'
import { folded, isDraft } from './drafts.ts'
import { unwritten } from './goes-with.ts'
import { holdersOf } from './lookup.ts'
import {
  has,
  isAt,
  isLive,
  isTold,
  ontoLinks,
  plainIn,
  withCells,
  type Pending,
  type PendingCell,
  type Queue,
  type ReadRow,
  type Trouble,
} from './pending.ts'
import type { RefusalCode } from './refusal-text.ts'

// What becomes of the writes when one of them has its answer, or when the person decides (decision 0024,
// section 4). Whatever was typed into the same cell after it goes on from what the answer has made true.

const change = (queue: Queue, id: string, next: Partial<Pending>): Queue =>
  queue.map((one) => (one.id === id ? { ...one, ...next } : one))

/** It is on its way from now on, and stays as it is until its answer is there. */
export const sent = (
  queue: Queue,
  { id, cells }: Pick<Pending, 'id' | 'cells'>,
  request: NonNullable<Pending['request']>,
): Queue => change(queue, id, { phase: 'sent', request, cells })

/** Or a name of which the server is still to say whom it means. */
const hasValue = (one: Pending | undefined, spot: CellSpot): boolean =>
  one?.phase === 'lookup' ||
  one?.cells.some((cell) => isAt(cell, spotKey(spot)) && cell.value !== undefined) === true

/**
 * What was typed into the cell after `one`, up to the first value: a text that is none, still open or
 * not to be read, does not take the place of one, and what follows it still follows `one`. A name that waits
 * for `one` to be written follows it too, wherever it stands.
 */
function followers(queue: Queue, one: Pending, spot: CellSpot): Queue {
  const key = spotKey(spot)
  const at = queue.indexOf(one)
  const after = queue.filter(
    (other, i) =>
      has(other, one.record, key) &&
      (i > at || (other !== one && holdersOf(queue, other).includes(one))),
  )
  const first = after.findIndex((other) => hasValue(other, spot))
  return first === -1 ? after : after.slice(0, first + 1)
}

/**
 * Both are changes of one list, and the later one is listed already: it says from now on what the earlier one said
 * (`ontoLinks`). Listed beside it, that would be written over the later one when it is tried again.
 */
const isSaidBy = (later: Pending | undefined, { spot, isChange }: PendingCell): boolean =>
  isChange === true &&
  later?.phase === 'listed' &&
  later.cells.some(
    (cell) => isAt(cell, spotKey(spot)) && cell.isChange === true && cell.links !== undefined,
  )

/** `under`: what was typed there before it and is not known to be written: a change of a list says that too. */
const withBases = (
  one: Pending,
  spot: CellSpot,
  bases: readonly string[],
  under?: PendingCell,
): Pending => ({
  ...one,
  cells: one.cells.map((cell) =>
    isAt(cell, spotKey(spot)) ? { ...ontoLinks(cell, under), bases } : cell,
  ),
})

/**
 * All that a box had in it is sent as what differs from what stands there: where the row is not known, by these. Not a
 * change of a list, which goes by what was shown when it was made.
 */
const withLinksOf = (one: Pending, spot: CellSpot, row: ReadRow | null): Pending => ({
  ...one,
  cells: one.cells.map((cell) =>
    row === null || cell.links === undefined || cell.isChange === true || !isAt(cell, spotKey(spot))
      ? cell
      : { ...cell, links: linksAt(row.values, spot) },
  ),
})

/** What stands beside a cell, once these are there. */
const nearAfter = (near: Pending['near'], plains: ReadonlyMap<string, string>): Pending['near'] =>
  near.map((beside) => ({ ...beside, plain: plains.get(spotKey(beside.spot)) ?? beside.plain }))

/**
 * The rules of the server may have changed other cells with this write (decision 0030, §8). Nobody was in between,
 * so what the answer has there is the person's own doing, and what waits for such a cell is compared with it. Only
 * where it was compared with the record as it was before this write: a cell that something typed before it is still
 * to change goes on from that.
 */
function besideAnswer(
  queue: Queue,
  one: Pending,
  row: ReadRow,
  before: number,
): (other: Pending) => Pick<Pending, 'cells' | 'near'> {
  return (other) => {
    const { cells, near, phase, version } = other
    if (phase === 'listed' || version === null || version < before) return { cells, near }
    const earlier = queue.slice(0, queue.indexOf(other)).filter((ahead) => ahead !== one)
    const isFree = (cell: PendingCell): boolean => {
      const key = spotKey(cell.spot)
      return (
        isTold(row, [cell]) &&
        !has(one, other.record, key) &&
        !earlier.some((ahead) => has(ahead, other.record, key))
      )
    }
    // Of several any may stand there, as behind an undoing: this is one more of them.
    const basesNow = ({ bases, spot }: PendingCell): readonly string[] => {
      const now = plainIn(row, spot)
      if (bases.length === 1) return [now]
      return bases.includes(now) ? bases : [...bases, now]
    }
    return {
      cells: cells.map((cell) => (isFree(cell) ? { ...cell, bases: basesNow(cell) } : cell)),
      near: near.map((beside) =>
        valueAt(row.values, beside.spot) === undefined
          ? beside
          : { ...beside, plain: plainIn(row, beside.spot) },
      ),
    }
  }
}

/**
 * It is written. `row`: the record as the answer has it; null when this person sees it no more. When the
 * version is the next one, nobody was in between: what stands there now is what this write has made.
 */
/** `asked`: cells that were not written but asked for; what stood there stands there still. `made`: versions it has made. */
export function confirmed(
  queue: Queue,
  one: Pending,
  row: ReadRow | null,
  { asked = [], made = 1 }: { readonly asked?: Pending['cells']; readonly made?: number } = {},
): Queue {
  const before = one.request?.version ?? 0
  const isExact = row !== null && row.version <= before + made
  const version = isExact ? row.version : before + made
  const standing = (cell: PendingCell): string => {
    if (isExact && isTold(row, [cell])) return plainIn(row, cell.spot)
    return asked.includes(cell) ? (cell.bases.at(-1) ?? '') : plainOf(cell.value)
  }
  const plains = new Map(one.cells.map((cell) => [spotKey(cell.spot), standing(cell)]))
  const rebased = one.cells.reduce<Queue>((all, { spot }) => {
    const next = new Set(followers(queue, one, spot).map(({ id }) => id))
    const bases = [plains.get(spotKey(spot)) ?? '']
    const stands = isExact && isTold(row, [{ spot, text: '', bases }]) ? row : null
    return all.map((other) =>
      next.has(other.id) ? withLinksOf(withBases(other, spot, bases), spot, stands) : other,
    )
  }, queue)
  const beside = isExact ? besideAnswer(rebased, one, row, before) : null
  return rebased
    .filter(({ id }) => id !== one.id)
    .map((waiting) => {
      if (waiting.record !== one.record) return waiting
      const other = { ...waiting, ...beside?.(waiting) }
      const near = nearAfter(other.near, plains)
      // Of a record that was opened just now: the server fills in what nobody typed.
      const isOpened = one.kind === 'create' && other.version === null
      const isFilled = isOpened && isExact
      const cells = isFilled
        ? other.cells.map((cell) =>
            has(one, one.record, spotKey(cell.spot))
              ? cell
              : { ...cell, bases: [plainIn(row, cell.spot)] },
          )
        : other.cells
      const isFromThen = isOpened || (other.version !== null && other.version >= before)
      const next = isFromThen ? Math.max(other.version ?? 0, version) : other.version
      return { ...other, near, cells, version: next }
    })
}

/** It stands there already: somebody else was faster. What was typed beside it is looked for there, as after a write. */
export function stoodAlready(queue: Queue, one: Pending): Queue {
  const plains = new Map(one.cells.map(({ spot, value }) => [spotKey(spot), plainOf(value)]))
  return queue
    .filter((other) => other !== one)
    .map((other) =>
      other.record === one.record ? { ...other, near: nearAfter(other.near, plains) } : other,
    )
}

/** What would have been emptied with it (goes-with.ts) stands there still, also for what was typed there since. */
export const withoutEmptying = (queue: Queue, one: Pending, bare: Pending): Queue =>
  one.cells
    .filter(({ spot }) => !has(bare, one.record, spotKey(spot)))
    .reduce<Queue>((all, { spot, bases }) => {
      const next = new Set(followers(queue, one, spot).map(({ id }) => id))
      return all.map((other) => (next.has(other.id) ? withBases(other, spot, bases) : other))
    }, queue)
    .map((other) => (other === one ? bare : other))

/**
 * It is not written, or nobody can say (`isUnsure`): it goes to the list, without the cells into which
 * something else was typed since. That is compared with what stood there before this one.
 */
export function listed(
  queue: Queue,
  one: Pending,
  trouble: Trouble,
  { isUnsure = false }: { readonly isUnsure?: boolean } = {},
): Queue {
  const next = { phase: 'listed', trouble, tries: 0, faults: 0, notBefore: 0 } as const
  const request = isUnsure ? one.request : null
  const bare = isUnsure ? one : unwritten(queue, one)
  if (bare.cells.length !== one.cells.length)
    return listed(withoutEmptying(queue, one, bare), bare, trouble)
  if (one.kind === 'create') {
    // Nobody knows whether the record is there: what was typed after it waits behind it.
    if (isUnsure) return change(queue, one.id, next)
    // A row again that is filled in: it goes when what is wrong has been put right.
    if (isDraft(one)) {
      const draft = { ...one.draft, wasLeft: true } as const
      return folded(change(queue, one.id, { ...next, request, draft, phase: 'draft' }))
    }
    return drawnIn(change(queue, one.id, { ...next, request }), one)
  }
  const followed = one.cells.map((cell) => ({ cell, after: followers(queue, one, cell.spot) }))
  // A half text is not replaced by a value of another table: nobody has seen it in the list yet.
  const left = followed.filter(
    ({ cell, after }) =>
      cell.value === undefined ||
      !(hasValue(after.at(-1), cell.spot) || (!isUnsure && isSaidBy(after.at(-1), cell))),
  )
  const rebased = followed.reduce<Queue>((all, { cell, after }) => {
    return all.map((other) => {
      if (!after.some(({ id }) => id === other.id)) return other
      // An open cell shows this value: whatever is typed there now, also what was there before, is a change.
      const isKnown = !isUnsure && other.phase !== 'box'
      const bases =
        isKnown || cell.value === undefined ? cell.bases : [plainOf(cell.value), ...cell.bases]
      const version = Math.min(other.version ?? Infinity, one.version ?? Infinity)
      return {
        ...withBases(other, cell.spot, bases, cell),
        version: Number.isFinite(version) ? version : null,
        // Nothing was emptied by this one: that is left to what was typed after it.
        ...(isKnown && (other.empties ?? []).length === 0 && one.empties !== undefined
          ? { empties: one.empties }
          : {}),
      }
    })
  }, queue)
  return rebased.flatMap((other) =>
    other.id === one.id
      ? withCells(
          { ...one, ...next, request },
          left.map(({ cell }) => cell),
        )
      : [other],
  )
}

/** A record that was not opened: what was typed into it afterwards is a part of the draft again. */
function drawnIn(queue: Queue, { id, record }: Pending): Queue {
  const later = queue.filter((one) => one.id !== id && one.record === record && isLive(one))
  return queue
    .filter((one) => !later.includes(one))
    .map((one) => {
      if (one.id !== id) return one
      const typed = new Map(
        [...one.cells, ...later.flatMap(({ cells }) => cells)].map((cell) => [
          spotKey(cell.spot),
          { ...cell, bases: [''] },
        ]),
      )
      return { ...one, cells: [...typed.values()] }
    })
}

/** It was sent before, and what became of it then is not known: a refusal now says nothing of that. */
export const isUnsure = ({ phase, request, tries }: Pending): boolean =>
  request !== null && (phase === 'listed' || tries > 0)

/**
 * The record is gone, or closed to this person: nothing more can be written into it. `upTo`: what stands behind that in
 * the line is written when it is there again.
 */
export const gone = (queue: Queue, record: string, code: RefusalCode, upTo?: Pending): Queue =>
  (upTo === undefined ? queue : queue.slice(0, queue.indexOf(upTo)))
    // An undoing has an answer of its own.
    .filter((one) => one.record === record && one.phase !== 'box' && one.kind !== 'revert')
    .reduce((all, { id }) => {
      const one = all.find((other) => other.id === id)
      if (one === undefined) return all
      return listed(all, one, { code }, { isUnsure: isUnsure(one) })
    }, queue)

/**
 * The record had another version: compared again, it goes as another request. `isTold`: with what stands
 * there now; otherwise the server is to say it once more.
 */
export const clashed = (queue: Queue, one: Pending, isTold: boolean): Queue =>
  change(queue, one.id, {
    ...{ phase: 'waiting', request: null, tries: 0, faults: 0, notBefore: 0 },
    ...{ cells: unwritten(queue, one).cells },
    clashes: one.clashes + (isTold ? 1 : 0),
  })

/** No answer, or an error of the server: the same request goes once more. */
export const failed = (
  queue: Queue,
  one: Pending,
  { isFault, notBefore }: { readonly isFault: boolean; readonly notBefore: number },
): Queue =>
  change(queue, one.id, {
    tries: one.tries + 1,
    faults: one.faults + (isFault ? 1 : 0),
    notBefore,
  })

export const isLookup = ({ cells }: Pending): boolean =>
  cells.some(({ value, look }) => value === undefined && look !== undefined)
export const isWhole = ({ cells }: Pending): boolean =>
  cells.every(({ value, look }) => value !== undefined || look !== undefined)

const nearNow = ({ near }: Pending, row: ReadRow): Pending['near'] =>
  near.map(({ spot }) => ({ spot, plain: plainIn(row, spot) }))

/**
 * "Try again" of the list: as if it was typed now, behind all the others; what waits for a record to be
 * opened stays behind it. Nothing happens to one that is asked about, or whose text could not be read. A name is
 * looked for beside what the row shows now.
 */
export function retried(queue: Queue, id: string, now: number, row: ReadRow | null): Queue {
  const one = queue.find((other) => other.id === id)
  if (one?.phase === 'draft') return change(queue, id, { trouble: null, at: now })
  if (one?.phase !== 'listed' || one.trouble?.asks !== undefined || !isWhole(one)) return queue
  const again =
    one.request === null
      ? ({ phase: isLookup(one) ? 'lookup' : 'waiting', tries: 0 } as const)
      : ({ phase: 'sent', tries: 1 } as const)
  const beside =
    isLookup(one) && row !== null ? { near: nearNow(one, row), version: row.version } : {}
  const next = {
    ...{ ...one, ...again, ...beside, at: now },
    ...{ trouble: null, faults: 0, notBefore: 0, clashes: 0 },
  }
  const isBehind = (other: Pending): boolean =>
    one.kind === 'create' && other !== one && other.record === one.record
  const before = queue.filter((other) => other !== one && !isBehind(other))
  return [...before, next, ...queue.filter(isBehind)]
}

/** A text that names more stands there: the person is asked, with what would be gone. `row`: as it was written over. */
export function askedOfText(one: Pending, trouble: Trouble, row: ReadRow | null): Trouble {
  const wrong = trouble.fields?.find(({ code }) => code === 'text_left')
  const cell = one.cells.find(({ spot }) => spot.field === wrong?.path)
  if (trouble.code !== 'text_left' || cell === undefined || row === null) return trouble
  const under = row.version === one.request?.version ? textAt(row, pathOf(cell.spot)) : undefined
  return { ...trouble, asks: 'text', ...(under === undefined ? {} : { under }) }
}

/** "Mine is to be written": over what is shown there now, and over nothing else. */
export function insisted(queue: Queue, id: string, row: ReadRow | null, now: number): Queue {
  const one = queue.find((other) => other.id === id)
  if (one?.phase !== 'listed' || one.trouble?.asks === undefined) return queue
  const again = { ...one, at: now, phase: 'waiting', trouble: null, clashes: 0 } as const
  // That others will see the record says nothing of what stands there: if that has changed, it is asked as well.
  if (one.trouble.asks === 'shares') return [...queue.filter((other) => other !== one), again]
  // Said of the text that was asked about: when another one stands there by now, the server asks again.
  const { asks, under, fields = [] } = one.trouble
  const isAsked = ({ field }: CellSpot): boolean =>
    asks === 'text' && fields.some(({ path, code }) => path === field && code === 'text_left')
  const cells =
    under === undefined
      ? one.cells
      : one.cells.map((cell) => (isAsked(cell.spot) ? { ...cell, drops: under } : cell))
  // Nothing is shown there: the question comes back with what stands there.
  const next =
    row === null || !isTold(row, one.cells)
      ? { ...again, cells }
      : {
          ...{ ...again, version: row.version },
          // Only this question shows what stands in the cell: after another one that is compared once more.
          cells:
            one.trouble.asks === 'cell'
              ? one.cells.map((cell) => ({ ...cell, bases: [plainIn(row, cell.spot)] }))
              : cells,
          near: nearNow(one, row),
        }
  return [...queue.filter((other) => other !== one), next]
}

/** Whether what is looked for in `one` depends on a cell of `ground`. */
const standsOn = (one: Pending, ground: Pending): boolean =>
  one.phase === 'lookup' &&
  one.record === ground.record &&
  one.cells.some(({ spot: { within = [] } }) =>
    ground.cells.some(({ spot }) => spot.item === undefined && within.includes(spot.field)),
  )

/**
 * "Empty that": these cells of the record go with it, in one request. What was typed beside it is looked for once
 * this is saved, and comes behind it in the line: it is not to be emptied by it.
 */
export function emptiedBeside(
  queue: Queue,
  id: string,
  spots: readonly CellSpot[],
  row: ReadRow | null,
  now: number,
): Queue {
  const one = queue.find((other) => other.id === id)
  const isKnown = one?.cells.every(({ value }) => value !== undefined) === true
  if (one?.phase !== 'listed' || row === null || !isKnown) return queue
  const more = spots
    .filter((spot) => !one.cells.some((cell) => isAt(cell, spotKey(spot))))
    .map((spot) => ({ spot, text: '', value: null, bases: [plainIn(row, spot)] }))
  const next: Pending = {
    ...{ ...one, at: now, phase: 'waiting', trouble: null, clashes: 0 },
    cells: [...one.cells, ...more],
  }
  const behind = queue.filter((other) => standsOn(other, one))
  return queue.flatMap((other) => {
    if (behind.includes(other)) return []
    return other === one ? [next, ...behind] : [other]
  })
}

/**
 * "Leave it": of a record that was not opened, all of it. A name that was typed to be looked for on what is left
 * now is not looked for on what stands there instead: the person has not asked for that.
 */
export function dropped(queue: Queue, id: string): Queue {
  const one = queue.find((other) => other.id === id)
  if (one?.phase !== 'listed' && one?.phase !== 'draft') return queue
  return queue
    .filter((other) => (one.kind === 'create' ? other.record !== one.record : other !== one))
    .map((other) =>
      standsOn(other, one)
        ? { ...other, phase: 'listed', trouble: { code: 'ground_left' } }
        : other,
    )
}

/** Of a cell: what was typed last. */
export const lastOf = (queue: Queue, record: string, key: string): Pending | undefined =>
  queue.findLast((one) => one.phase !== 'box' && has(one, record, key))
