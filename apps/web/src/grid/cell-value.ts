import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { misfitAfter, misfitOf, textAt, type Misfit } from './marks/marks.ts'
import type { GridColumn, GridOption, GridRow, Label } from './types.ts'

// What a cell says, from the value as the server sent it (decision 0019, sections 1 and 2). The text
// is the same for the eye, for a screen reader and for the line under the table.

export type Tone = 'ok' | 'pending' | 'error' | 'neutral' | 'accent'

export type CellView =
  /** `says`: what leaving it empty means ("All"). */
  | { readonly kind: 'empty'; readonly says?: string }
  /** This person may not see it on this row: never taken for an empty one. */
  | { readonly kind: 'closed' }
  | {
      readonly kind: 'value'
      readonly text: string
      readonly tone?: Tone
      /** There is more here that this person may not see. */
      readonly more?: true
      /** It is no value: a text of an upload stands where one would (marks/). */
      readonly misfit?: Misfit
    }

export interface CellContext {
  readonly t: Translate
  readonly locale: Locale
  readonly lists: Readonly<Record<string, readonly GridOption[]>>
  /** What each rule says of a value that is to be looked at, by its id. */
  readonly doubts?: Readonly<Record<string, Label>> | undefined
}

const EMPTY: CellView = { kind: 'empty' }
const CLOSED: CellView = { kind: 'closed' }

type Values = Readonly<Record<string, unknown>>
const isValues = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string'
const own = (values: unknown, name: string): unknown =>
  isValues(values) && Object.hasOwn(values, name) ? values[name] : undefined

/** "name" or "name[2]": which of the linked records. */
const STEP = /^([^[\]]+)(?:\[(\d+)\])?$/
function stepOf(part: string): { readonly name: string; readonly place: number | null } {
  const [, name = part, place] = STEP.exec(part) ?? []
  return { name, place: place === undefined ? null : Number(place) }
}

/** The group a column of a repeated group stands in; its upper heading is named "group.item". */
function groupOf({
  path,
  top,
}: GridColumn): { readonly group: string; readonly field: string } | null {
  const [item = '', ...rest] = path.split('.')
  if (top === undefined || rest.length === 0 || !top.id.endsWith(`.${item}`)) return null
  return { group: top.id.slice(0, -item.length - 1), field: rest.join('.') }
}

/** A role closes a field in every item of a group at once, and names it without the item. */
export function isClosed({ closed }: GridRow, column: GridColumn): boolean {
  if (closed.length === 0) return false
  const group = groupOf(column)
  const name = group === null ? stepOf(column.path.split('.')[0] ?? '').name : null
  return closed.some(
    (path) =>
      path === column.path ||
      path === name ||
      (group !== null && (path === group.group || path === `${group.group}.${group.field}`)),
  )
}

/** One of the places of a link with places: by the number it carries, never by counting. */
function inPlace(value: unknown, place: number): unknown {
  if (!isValues(value) || !Array.isArray(value['items'])) return undefined
  const item = (value['items'] as readonly unknown[]).find((one) => own(one, 'slot') === place)
  const hidden = value['hiddenSlots']
  const isHidden = Array.isArray(hidden) && hidden.includes(place)
  return { items: item === undefined ? [] : [item], hasHidden: isHidden }
}

/** Follows the path through groups and links, down to what the cell shows; undefined: the row does not have it. */
export function rawValue({ values }: GridRow, column: GridColumn): unknown {
  const group = groupOf(column)
  if (group !== null) {
    const item = column.path.split('.')[0] ?? ''
    return own(own(own(values, group.group), item), group.field)
  }
  const [first = '', ...rest] = column.path.split('.')
  const { name, place } = stepOf(first)
  const whole = own(values, name)
  const value = place === null ? whole : inPlace(whole, place)
  return rest.length === 0 ? value : throughLinks(value, rest)
}

interface Collected {
  readonly found: readonly unknown[]
  /** On any of the links on the way: what is behind it is not told, and that there is something is. */
  readonly hasHidden: boolean
}

/** The values of the linked records under a name, through as many links as the path has. */
function collect(value: unknown, [name = '', ...rest]: readonly string[]): Collected {
  if (!isValues(value) || !Array.isArray(value['items'])) return { found: [], hasHidden: false }
  const inside = (value['items'] as readonly unknown[])
    .map((item) => own(own(item, 'values'), name))
    .filter((one) => one !== undefined && one !== null)
  const further =
    rest.length > 0
      ? inside.map((one) => collect(one, rest))
      : [{ found: inside, hasHidden: false }]
  return {
    found: further.flatMap(({ found }) => found),
    hasHidden: value['hasHidden'] === true || further.some(({ hasHidden }) => hasHidden),
  }
}

function throughLinks(value: unknown, path: readonly string[]): unknown {
  const { found, hasHidden } = collect(value, path)
  return hasHidden || found.length > 1 ? { several: found, hasHidden } : found[0]
}

const TONES: Readonly<Record<string, Tone>> = {
  green: 'ok',
  red: 'error',
  yellow: 'pending',
  orange: 'pending',
  amber: 'pending',
  gray: 'neutral',
  grey: 'neutral',
  blue: 'accent',
}

const numbers = new Map<string, Intl.NumberFormat>()
export function numberText(value: number, locale: Locale, unit: string | undefined): string {
  const style = unit === '%' ? 'percent' : 'decimal'
  const key = `${locale} ${style}`
  const kept = numbers.get(key)
  const format =
    kept ??
    new Intl.NumberFormat(locale, { style, maximumFractionDigits: style === 'percent' ? 2 : 10 })
  if (kept === undefined) numbers.set(key, format)
  return format.format(style === 'percent' ? value / 100 : value)
}

/** What is worked out has no type of its own. */
const DATED: ReadonlySet<string> = new Set(['date', 'computed'])
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const days = new Map<string, Intl.DateTimeFormat>()
/** A day belongs to no zone: it is written as it was typed, wherever the reader sits. */
export function dayText(value: string, locale: Locale): string {
  const parts = DAY.exec(value)
  if (parts === null) return value
  const [, year, month, day] = parts
  if (locale === 'tr') return `${day ?? ''}.${month ?? ''}.${year ?? ''}`
  const format =
    days.get(locale) ??
    new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    })
  days.set(locale, format)
  return format.format(new Date(`${value}T00:00:00Z`))
}

const moments = new Map<string, Intl.DateTimeFormat>()
function momentText(value: string, locale: Locale): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const kept = moments.get(locale)
  const format = kept ?? new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
  if (kept === undefined) moments.set(locale, format)
  return format.format(date)
}

/** `more`: there is something beside it that this person may not see. */
const valueView = (text: string, hasHidden: boolean, tone?: Tone): CellView => ({
  kind: 'value',
  text,
  ...(tone === undefined ? {} : { tone }),
  ...(hasHidden ? { more: true } : {}),
})

function choiceOf(
  value: unknown,
  hasHidden: boolean,
  column: GridColumn,
  { locale, lists }: CellContext,
): CellView {
  const options = lists[column.list ?? ''] ?? []
  // Of several linked records each may have several.
  const chosen = [value].flat(2).filter(isText)
  if (chosen.length === 0) return hasHidden ? CLOSED : EMPTY
  const found = chosen.map((id) => options.find((option) => option.id === id))
  // a field that takes several: their short names, also where only one is chosen
  const isShort = Array.isArray(value)
  const nameIn = (option: GridOption | undefined): GridOption['label'] =>
    (isShort ? option?.short : undefined) ?? option?.label ?? {}
  const text = chosen.map((id, at) => labelText(nameIn(found[at]), locale, id)).join(', ')
  return valueView(text, hasHidden, TONES[(found.length === 1 ? found[0]?.color : undefined) ?? ''])
}

/** A person, a party or a linked record: by the name the server gave it. */
function nameOf(value: unknown, { t }: CellContext): string | null {
  if (isText(value)) return value
  if (own(value, 'other') === true) return t('grid_other_person')
  for (const name of ['label', 'key', 'name']) {
    const text = own(value, name)
    if (isText(text)) return text
  }
  return null
}

/** Never empty: something is there, also where its form is not known here. */
function scalarText(value: unknown, column: GridColumn, context: CellContext): string {
  const { t, locale } = context
  if (typeof value === 'boolean') return t(value ? 'grid_yes' : 'grid_no')
  if (typeof value === 'number') {
    const text = numberText(value, locale, column.unit)
    return column.unit === undefined || column.unit === '%' ? text : `${text} ${column.unit}`
  }
  if (isText(value)) {
    // A text that looks like a day is a text: what somebody typed is not written another way.
    if (DATED.has(column.type)) return dayText(value, locale)
    return column.type === 'datetime' ? momentText(value, locale) : value
  }
  const [from, to] = [own(value, 'from'), own(value, 'to')]
  if (typeof from === 'number' && typeof to === 'number') {
    return t('grid_range', {
      from: numberText(from, locale, undefined),
      to: numberText(to, locale, undefined),
    })
  }
  return nameOf(value, context) ?? t('grid_unshown')
}

function listView(
  list: readonly unknown[],
  hasHidden: boolean,
  column: GridColumn,
  context: CellContext,
): CellView {
  const text = list.map((one) => scalarText(one, column, context)).join(', ')
  if (text === '') return hasHidden ? CLOSED : EMPTY
  return valueView(text, hasHidden)
}

export function cellView(row: GridRow, column: GridColumn, context: CellContext): CellView {
  const view = valueOf(row, column, context)
  const text = view.kind === 'empty' ? textAt(row, column.path) : undefined
  if (text !== undefined) return { kind: 'value', text, misfit: misfitOf(column.type) }
  const says = view.kind === 'empty' ? labelText(column.emptyLabel ?? {}, context.locale, '') : ''
  return says === '' ? view : { kind: 'empty', says }
}

function valueOf(row: GridRow, column: GridColumn, context: CellContext): CellView {
  if (isClosed(row, column)) return CLOSED
  const value = rawValue(row, column)
  if (value === undefined || value === null || value === '') return EMPTY
  const several = own(value, 'several') ?? own(value, 'items')
  const hasHidden = own(value, 'hasHidden') === true
  if (column.type === 'choice') return choiceOf(several ?? value, hasHidden, column, context)
  const list = several ?? value
  if (!Array.isArray(list)) return valueView(scalarText(value, column, context), false)
  // Rows of a table inside the record: a cell says how many, the page of the record shows them.
  if (column.type === 'table' && list.length > 0) {
    return valueView(context.t('grid_rows_inside', { n: list.length }), hasHidden)
  }
  return listView(list, hasHidden, column, context)
}

/** Whether its text is the value and nothing else, as a sentence can take it in ("set to 6 m"): none of it is untold. */
export const isPlain = (view: CellView, { t }: CellContext): boolean =>
  view.kind !== 'closed' &&
  (view.kind === 'empty' ||
    (view.more !== true &&
      ![t('grid_other_person'), t('grid_unshown')].some((words) => view.text.includes(words))))

/** The same in words, for a screen reader and the line under the table; null: the cell is empty. */
export function cellText(view: CellView, { t }: CellContext): string | null {
  if (view.kind === 'empty') return view.says ?? null
  if (view.kind === 'closed') return t('grid_closed_long')
  if (view.misfit !== undefined) return misfitAfter(t, view.misfit, view.text)
  return view.more === true ? `${view.text}, ${t('grid_more_closed_long')}` : view.text
}
