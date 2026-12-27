import { plainOf, spotKey, valueAt, type CellSpot } from './cell-spot.ts'
import { groundsIn, isDraft, isOpenDraft, unknownIn, type Draft } from './drafts.ts'
import { besideOf, type Beside, type Lookup } from './lookup.ts'
import {
  fresh,
  type NewCell,
  type Pending,
  type PendingCell,
  type Queue,
  type ReadRow,
} from './pending.ts'

// Which record a name means hangs on what the row had when it was found: SP-01 of one drawing is another part than SP-01
// of the next (decision 0024, section 10.13). So the record is good only beside that. Once the row has another drawing
// the record goes, and the name stays: it is looked for in that one, as if it were typed now. However the row came to
// have the two, this is asked of it in one place. Plain data and functions.

/** The value with what it was found beside; of any other cell nothing is noted. */
export const foundBeside = <C extends NewCell>(cell: C, beside: Beside): C =>
  typeof cell.value === 'string' && (cell.spot.within ?? []).length > 0 ? { ...cell, beside } : cell

/** What it stands beside in a record, as that was read; undefined: nobody can say. */
export function besideIn(values: ReadRow['values'], spot: CellSpot): Beside | undefined {
  const spots = (spot.within ?? []).map((field): CellSpot => ({ field, link: true }))
  if (spots.length === 0 || spots.some((one) => valueAt(values, one) === undefined))
    return undefined
  return besideOf({
    spot,
    near: spots.map((one) => ({ spot: one, plain: plainOf(valueAt(values, one)) })),
  })
}

/** A row begins with these, among `all` of it: what nobody has noted anything of was given to it together. */
export const foundTogether = (
  cells: readonly NewCell[],
  all: readonly NewCell[] = cells,
): readonly NewCell[] =>
  cells.map((cell) => {
    if (cell.beside !== undefined) return cell
    const near = groundsIn(all, cell.spot)
    return foundBeside(cell, besideOf({ spot: cell.spot, near }))
  })

/** Where nothing stands any more, nothing says that the record is another one's. */
const isMoved = ({ spot, value, beside }: PendingCell, now: Beside): boolean =>
  beside !== undefined &&
  typeof value === 'string' &&
  (spot.within ?? []).some((field) => now[field] !== undefined && now[field] !== beside[field])

/** Between the parts of the number of a record, as a list shows it. */
const PARTS = ' / '
/** What the person reads in the cell; null: after a page was loaded again it has yet to be asked. */
function nameOf({ text, shown, look }: PendingCell): string | null {
  // In a list the drawing stands before the number: it is the other one's.
  const name = look?.isChosen === true ? shown?.split(PARTS).at(-1) : (shown ?? text)
  return name === undefined || name.trim() === '' ? null : name.trim()
}

/**
 * Where the person has typed another name over it that is not known yet, only that one is looked for: it is what they
 * see. What is under it stays as it is, is not sent (`toBeSent`), and is asked about once theirs is taken back.
 */
function anewIn(
  queue: Queue,
  one: Draft,
): { readonly row: Draft; readonly sought: readonly Pending[] } {
  const typedOver = unknownIn(queue, one)
  const found = one.cells.map((cell) => {
    if (typedOver.has(spotKey(cell.spot))) return { cell, sought: null }
    const near = groundsIn(one.cells, cell.spot)
    const name = isMoved(cell, besideOf({ spot: cell.spot, near })) ? nameOf(cell) : null
    return cell.look === undefined || name === null
      ? { cell, sought: null }
      : { cell, sought: soughtFor(one, cell, { ...cell.look, name, near }) }
  })
  const sought = found.flatMap((all) => all.sought ?? [])
  if (sought.length === 0) return { row: one, sought }
  const cells = found.flatMap((all) => (all.sought === null ? [all.cell] : []))
  return { row: { ...one, cells }, sought }
}

const soughtFor = (
  { id, record, view, at }: Draft,
  { spot, heading, isCarried, on }: PendingCell,
  { path, of, name, near }: Lookup & Pick<Pending, 'near'> & { readonly name: string },
): Pending => ({
  ...{ ...fresh, record, view, near, at, version: null, kind: 'update', phase: 'lookup' },
  id: `${id} ${spotKey(spot)}`,
  cells: [
    {
      ...{ spot, text: name, look: { path, of, parts: [{ text: name }] }, bases: [''] },
      ...(heading === undefined ? {} : { heading }),
      ...(isCarried === undefined ? {} : { isCarried }),
      ...(on === undefined ? {} : { on }),
    },
  ],
})

/** The names of the rows under the table that are to be looked for once more; the same queue where there are none. */
export function namesAnew(queue: Queue): {
  readonly queue: Queue
  readonly sought: readonly Pending[]
} {
  const all = queue.map((one) =>
    isDraft(one) && isOpenDraft(one) ? anewIn(queue, one) : { row: one, sought: [] },
  )
  const sought = all.flatMap((one) => one.sought)
  if (sought.length === 0) return { queue, sought }
  return { queue: all.flatMap((one) => [one.row, ...one.sought]), sought }
}
