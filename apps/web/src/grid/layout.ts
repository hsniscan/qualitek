import type { GridColumn, Label } from './types.ts'

// Where everything in the table stands, as plain arithmetic (decision 0021, section 1): rows have one
// height and columns a known width, so what is in sight follows from how far the table is scrolled.

export const HEAD_HEIGHT = 72
/** Rows drawn beyond both edges, so that a step of the wheel meets rows that are already there. */
const ROWS_BEYOND = 8
/** The same sideways, in pixels. */
const PIXELS_BEYOND = 300
/** The columns move on in steps: otherwise every row would be drawn again every few pixels. */
const COLUMN_STEP = 4
/** Firefox draws nothing taller than about 17.8 million pixels. */
const TALLEST_BODY = 15_000_000
/** Frozen columns that take more of the table than this become one. */
const FROZEN_SHARE = 0.45

const MERGED_WIDTH = 140
/** Of what stands beside the frozen columns: a column that can be read. */
const MIN_REST = 100
const NARROWEST = 72
const WIDEST = 280

/** By the type of the value; anything else is as wide as a short text. */
const TYPE_WIDTH: Readonly<Record<string, number>> = {
  number: 72,
  boolean: 72,
  choice: 96,
  date: 108,
  datetime: 150,
  long_text: 220,
}
const OTHER_WIDTH = 104
/** A bold letter of a heading, and what stands beside the text. */
const LETTER = 7
const BESIDE = 26
const CLOCK = 20
/** The button of a group that can be folded, beside its name. */
const FOLD = 28
/** Letters of a heading that is not broken. */
const ONE_LINE = 12

export interface PlacedColumn {
  /** The path; of the merged column the paths of all it stands for. */
  readonly id: string
  /** One, or on a narrow screen every frozen column. */
  readonly parts: readonly GridColumn[]
  readonly frozen: boolean
  /** From the left edge of its own part of the table, frozen or scrolling. */
  readonly left: number
  readonly width: number
}

/** An upper heading over neighbouring columns. */
export interface Band {
  readonly id: string
  readonly label: Label
  /** Where the label has no room. */
  readonly short?: Label | undefined
  readonly left: number
  readonly width: number
  /** Null: the group cannot be folded. */
  readonly open: boolean | null
}

export interface GridLayout {
  /** The frozen ones first, each part from the left. */
  readonly columns: readonly PlacedColumn[]
  readonly frozenCount: number
  readonly frozenWidth: number
  /** Of everything that scrolls sideways. */
  readonly scrollWidth: number
  readonly bands: readonly Band[]
  readonly frozenBands: readonly Band[]
  /** Where a line runs from the headings to the last row: on both sides of every group. */
  readonly edges: readonly number[]
  /** The frozen columns are one: a row needs the height for two lines. */
  readonly merged: boolean
}

/** Rows and columns from the first to before the last. */
export interface GridWindow {
  readonly firstRow: number
  readonly endRow: number
  readonly firstColumn: number
  readonly endColumn: number
}

const textLength = (label: Label): number =>
  Math.max(0, ...Object.values(label).map((text) => longestLine(text)))

/** A long heading takes two lines: what counts is the longer of the best two halves. */
function longestLine(text: string): number {
  if (text.length <= ONE_LINE) return text.length
  const words = text.split(' ')
  const cuts = words.map((_, at) =>
    Math.max(words.slice(0, at).join(' ').length, words.slice(at).join(' ').length),
  )
  return Math.min(...cuts)
}

export function columnWidth({ type, label, later, unit = '' }: GridColumn): number {
  const value = (TYPE_WIDTH[type] ?? OTHER_WIDTH) + (unit.length > 1 ? unit.length * LETTER : 0)
  const heading = textLength(label) * LETTER + BESIDE + (later === undefined ? 0 : CLOCK)
  return Math.min(WIDEST, Math.max(NARROWEST, value, heading))
}

/**
 * The groups that can be folded, and whether each is open. One that has nothing to show while it is
 * folded cannot be: with its heading the way to open it would be gone.
 */
function foldingGroups(
  columns: readonly GridColumn[],
  open: ReadonlySet<string>,
): ReadonlyMap<string, boolean> {
  const idsOf = (some: readonly GridColumn[]): ReadonlySet<string> =>
    new Set(some.flatMap(({ top }) => top?.id ?? []))
  const kept = idsOf(columns.filter(({ summary }) => summary !== false))
  const rest = idsOf(columns.filter(({ summary }) => summary === false))
  return new Map([...rest].filter((id) => kept.has(id)).map((id) => [id, open.has(id)]))
}

/** The groups whose other columns are not seen now. */
export const foldedGroups = (
  columns: readonly GridColumn[],
  open: ReadonlySet<string>,
): ReadonlySet<string> =>
  new Set([...foldingGroups(columns, open)].flatMap(([id, isOpen]) => (isOpen ? [] : [id])))

function place(columns: readonly GridColumn[], frozen: boolean): readonly PlacedColumn[] {
  let left = 0
  return columns.map((column) => {
    const width = columnWidth(column)
    const placed = { id: column.path, parts: [column], frozen, left, width }
    left += width
    return placed
  })
}

const widthOf = (columns: readonly PlacedColumn[]): number => {
  const last = columns.at(-1)
  return last === undefined ? 0 : last.left + last.width
}

/** Whether a name can be read whole over its columns; reckoned as the widths of those are. */
export const fitsBand = (name: string, { width, open }: Band): boolean =>
  name.length * LETTER + BESIDE + (open === null ? 0 : FOLD) <= width

/** One heading for each run of neighbours: over a column that came between it is written again. */
function bandsOf(
  placed: readonly PlacedColumn[],
  folding: ReadonlyMap<string, boolean>,
): readonly Band[] {
  const bands: Band[] = []
  let before: string | undefined
  for (const { parts, left, width } of placed) {
    const top = parts.length === 1 ? parts[0]?.top : undefined
    const last = bands.at(-1)
    if (top !== undefined && last !== undefined && before === top.id) {
      bands[bands.length - 1] = { ...last, width: last.width + width }
    } else if (top !== undefined) {
      bands.push({ ...top, left, width, open: folding.get(top.id) ?? null })
    }
    before = top?.id
  }
  return bands
}

/**
 * `room`: how wide the table is on screen; 0 while that is not known. `defined`: the columns before
 * somebody hid some. What is folded follows from those, so hiding a column never brings another one out.
 * `isShared`: a card takes a part of the room. The frozen columns stay what they are then as long as another one has
 * room beside them: in one they would be other rows, and a new row could not be typed into (decision 0032, section 3).
 */
export function layoutOf(
  columns: readonly GridColumn[],
  open: ReadonlySet<string>,
  room: number,
  defined: readonly GridColumn[] = columns,
  isShared = false,
): GridLayout {
  const folding = foldingGroups(columns, open)
  const folded = foldedGroups(defined, open)
  const unfolded = columns.filter(
    ({ top, summary }) => summary !== false || !folded.has(top?.id ?? ''),
  )
  // A table without a column says nothing.
  const shown = unfolded.length === 0 ? columns : unfolded
  const apart = place(
    shown.filter(({ frozen }) => frozen === true),
    true,
  )
  const rest = place(
    shown.filter(({ frozen }) => frozen !== true),
    false,
  )
  const most = isShared ? room - MIN_REST : room * FROZEN_SHARE
  const merged = apart.length > 1 && room > 0 && widthOf(apart) > most
  const held: readonly PlacedColumn[] = merged
    ? [
        {
          id: apart.map(({ id }) => id).join(' '),
          parts: apart.flatMap(({ parts }) => parts),
          frozen: true,
          left: 0,
          width: MERGED_WIDTH,
        },
      ]
    : apart
  const bands = bandsOf(rest, folding)
  return {
    columns: [...held, ...rest],
    frozenCount: held.length,
    frozenWidth: widthOf(held),
    scrollWidth: widthOf(rest),
    bands,
    edges: [...new Set(bands.flatMap(({ left, width }) => [left, left + width]))],
    frozenBands: bandsOf(held, folding),
    merged,
  }
}

/**
 * The first of the rows under the list, over which there is a line of its own, as high as a row (decision 0024,
 * section 5); null: there is none.
 */
export type BandAt = number | null

/** The one place that knows where a row stands. What opens under a row (decision 0022) comes in here. */
export const rowTop = (row: number, rowHeight: number, band: BandAt = null): number =>
  (band !== null && row >= band ? row + 1 : row) * rowHeight
export function rowAt(pixels: number, rowHeight: number, band: BandAt = null): number {
  const line = Math.floor(pixels / rowHeight)
  return band !== null && line > band ? line - 1 : line
}

/** How many rows can be drawn at all. */
export const drawableRows = (total: number, rowHeight: number): number =>
  Math.min(total, Math.floor(TALLEST_BODY / rowHeight))

/** The scrolling column at this many pixels, as a place in `columns`. */
function columnAt({ columns, frozenCount }: GridLayout, pixels: number): number {
  let low = frozenCount
  let high = columns.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    const { left, width } = columns[middle] ?? { left: 0, width: 0 }
    if (left + width <= pixels) low = middle + 1
    else high = middle
  }
  return Math.max(low, frozenCount)
}

/** The column under a point of the table, so far from its left edge; also in a row that has no cells yet. */
export function columnUnder(layout: GridLayout, x: number, scrolled: number): number {
  const { columns, frozenCount, frozenWidth } = layout
  if (x >= frozenWidth) return columnAt(layout, x - frozenWidth + scrolled)
  const passes = columns.slice(0, frozenCount).findIndex(({ left, width }) => left + width > x)
  return Math.max(0, passes)
}

export interface Viewport {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

/** The columns in sight, without those drawn beyond the edges; the frozen ones always are. */
export function columnsInSight(
  layout: GridLayout,
  { left, width }: Viewport,
): readonly [number, number] {
  const { columns, frozenCount, frozenWidth } = layout
  if (columns.length === frozenCount) return [frozenCount, frozenCount]
  const room = Math.max(0, width - frozenWidth)
  return [columnAt(layout, left), columnAt(layout, left + room - 1) + 1]
}

export function rowsInSight(
  { top, height }: Viewport,
  rowHeight: number,
  total: number,
  band: BandAt = null,
): readonly [number, number] {
  const room = Math.max(0, height - HEAD_HEIGHT)
  const first = Math.min(rowAt(top, rowHeight, band), Math.max(0, total - 1))
  const lines = Math.ceil((top + room) / rowHeight)
  return [first, Math.min(total, band !== null && lines > band ? Math.max(band, lines - 1) : lines)]
}

export function windowOf(
  layout: GridLayout,
  view: Viewport,
  rowHeight: number,
  total: number,
  band: BandAt = null,
): GridWindow {
  const [firstRow, endRow] = rowsInSight(view, rowHeight, total, band)
  const { columns, frozenCount, frozenWidth } = layout
  const room = Math.max(0, view.width - frozenWidth)
  const from = columnAt(layout, view.left - PIXELS_BEYOND) - frozenCount
  const to = columnAt(layout, view.left + room + PIXELS_BEYOND) - frozenCount + 1
  const step = (value: number, round: (n: number) => number): number =>
    frozenCount + round(value / COLUMN_STEP) * COLUMN_STEP
  return {
    firstRow: Math.max(0, firstRow - ROWS_BEYOND),
    endRow: Math.min(total, endRow + ROWS_BEYOND),
    firstColumn: Math.min(columns.length, step(from, Math.floor)),
    endColumn: Math.min(columns.length, step(to, Math.ceil)),
  }
}

/** How far to scroll so that a cell is wholly in sight, not under the heading or the frozen part. */
export function scrollTo(
  layout: GridLayout,
  view: Viewport,
  rowHeight: number,
  cell: { readonly row: number; readonly column: number },
  /** The column comes to stand first, beside the frozen ones. */
  first = false,
  band: BandAt = null,
): { readonly top: number; readonly left: number } {
  const above = rowTop(cell.row, rowHeight, band)
  const room = Math.max(rowHeight, view.height - HEAD_HEIGHT)
  const top = cell.row < 0 ? view.top : within(view.top, room, above, rowHeight)
  const column = layout.columns[cell.column]
  if (column === undefined) return { top, left: view.left }
  // A frozen one is always in sight. Asked for by itself it is the beginning of the row.
  if (column.frozen) return { top, left: first ? 0 : view.left }
  const across = Math.max(0, view.width - layout.frozenWidth)
  const end = Math.max(0, layout.scrollWidth - across)
  return {
    top,
    left: first ? Math.min(column.left, end) : within(view.left, across, column.left, column.width),
  }
}

/** The least movement of a room that brings a thing into it; its start wins when it does not fit. */
function within(at: number, room: number, start: number, size: number): number {
  if (start < at || size > room) return start
  return start + size > at + room ? start + size - room : at
}
