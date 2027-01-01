import type { PastField } from '../../api/records-client.ts'
import type { Locale } from '../../messages.ts'
import { labelText } from '../../ui/show.ts'
import { cellText, cellView, type CellContext } from '../cell-value.ts'
import { misfitAfter, misfitOf } from '../marks/marks.ts'
import type { HistoryDeed, Who } from './history-lines.ts'
import { historyText } from './messages-history.ts'

// How a history is written: a value as the table writes it (cell-value.ts). An id is written nowhere.

const own = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined

/** A value has no row and no column of its own here: it is given one of each. */
const VALUE = 'value'
const NO_ROW = { id: '', version: 0, key: '', closed: [] }

/** The table writes an option that is in no list any more by its id: of what is long past there may be more. */
function isLostOption(value: unknown, { list }: PastField, { lists }: CellContext): boolean {
  const options = lists[list ?? ''] ?? []
  return [value].flat().some((id) => !options.some((option) => option.id === id))
}

/** Null: there was nothing. */
export function valueText(
  value: unknown,
  field: PastField | null,
  context: CellContext,
): string | null {
  const { t, locale } = context
  if (value === null || value === undefined) return null
  if (own(value, 'other') === true)
    return historyText(locale, field?.type === 'party' ? 'other_party' : 'other_person')
  if (field === null || (field.type === 'choice' && isLostOption(value, field, context)))
    return t('grid_unshown')
  const { name, type, unit, list } = field
  const column = { path: VALUE, label: name, name, type, unit, list }
  const text = cellText(
    cellView({ ...NO_ROW, values: { [VALUE]: value } }, column, context),
    context,
  )
  if (text === null || own(value, 'deleted') !== true) return text
  return historyText(locale, 'deleted_name', { name: text })
}

/** "WPS-09 (tanımsız ya da size açık değil)": a text of an upload, in the words of its cell. */
export const misfitText = (text: unknown, field: PastField | null, { t }: CellContext): string =>
  misfitAfter(t, misfitOf(field?.type ?? ''), typeof text === 'string' ? text : '')

export function whoText(actor: Who, locale: Locale): string {
  if (actor === null) return historyText(locale, 'left_person')
  return 'other' in actor ? historyText(locale, 'other_person') : actor.name
}

export const fieldText = (field: PastField | null, locale: Locale): string =>
  labelText(field?.name ?? {}, locale, historyText(locale, 'field_unnamed'))

export function deedText(deed: HistoryDeed, { t, locale }: CellContext): string {
  switch (deed.did) {
    case 'opened': {
      const { filled } = deed
      if (filled === null || filled === 0) return historyText(locale, 'opened')
      if (filled === 1) return historyText(locale, 'opened_with_one')
      return historyText(locale, 'opened_with', { n: filled.toLocaleString(locale) })
    }
    case 'given':
    case 'taken': {
      const name = own(deed.party, 'name')
      const party = typeof name === 'string' ? name : t('grid_unshown')
      return historyText(locale, deed.did, { party })
    }
    default:
      return historyText(locale, deed.did)
  }
}

const formats = new Map<string, Intl.DateTimeFormat>()
/** The day and the time in the project, wherever the reader sits: 25.12.2026 14:32. */
export function momentText(value: string, locale: Locale, timeZone: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const key = `${locale} ${timeZone}`
  try {
    const format =
      formats.get(key) ??
      new Intl.DateTimeFormat(locale === 'tr' ? 'tr' : 'en-GB', {
        ...{ day: '2-digit', month: locale === 'tr' ? '2-digit' : 'short', year: 'numeric' },
        ...{ hour: '2-digit', minute: '2-digit', timeZone },
      })
    formats.set(key, format)
    return format.format(date)
  } catch {
    // A zone this browser does not know.
    return value
  }
}
