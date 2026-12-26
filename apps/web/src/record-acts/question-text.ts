import { sentenceOf, type JsonObject, type Sentence } from '@qualitek/engine/records'
import type { ErrorCode } from '../api/contract.ts'
import type { TableView } from '../api/views-client.ts'
import { cellText, cellView, type CellContext } from '../grid/cell-value.ts'
import type { GridRow } from '../grid/types.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { MOST_COLUMNS } from './bin-list.ts'
import type { Linkers } from './deletion-run.ts'
import { deleteText, type DeleteMessageKey } from './messages-delete.ts'

// The sentences of the question whether a record is to be deleted (decision 0023, NK-3 §2 and §5), from what was read.

export type AskedView = Pick<TableView, 'columns' | 'form' | 'waits' | 'fills' | 'appliesTo'>

/** Where each word of a sentence stands in the values of a record: a field, or group, item and field. */
const wordsOf = ({ parts, values }: Sentence): readonly (readonly string[])[] =>
  [...parts, ...values].flatMap(({ fields, group }) =>
    fields.flatMap(({ name }) =>
      group === null ? [[name]] : group.items.map(({ id }) => [group.id, id, name]),
    ),
  )
/** As a view names it. */
const columnOf = (word: readonly string[]): string =>
  (word.length === 1 ? word : word.slice(1)).join('.')

/** What was asked for and is seen stands in the answer, also when it is empty. */
function isRead(values: unknown, [name = '', ...rest]: readonly string[]): boolean {
  if (typeof values !== 'object' || values === null || !Object.hasOwn(values, name)) return false
  return rest.length === 0 || isRead((values as Readonly<Record<string, unknown>>)[name], rest)
}

/** Those the sentence of a record is made from; none where its type has no sentence. */
export const sentenceColumns = ({ form }: Pick<AskedView, 'form'>): readonly string[] =>
  form?.sentence == null ? [] : [...new Set(wordsOf(form.sentence).map(columnOf))]

/** What the answer is to show of a record that somebody else has changed. As many as the server takes. */
export const columnsAsked = ({ columns, form }: AskedView): readonly string[] =>
  [...new Set([...columns.map(({ path }) => path), ...sentenceColumns({ form })])].slice(
    0,
    MOST_COLUMNS,
  )

/**
 * What the record says in words; null: it says nothing, or not all of it was read. A word that is missing would make a
 * rule look wider than it is.
 */
export function rowSentence(
  { form }: Pick<AskedView, 'form'>,
  { values, closed }: GridRow,
  locale: Locale,
): string | null {
  const sentence = form?.sentence ?? null
  if (sentence === null || !wordsOf(sentence).every((word) => isRead(values, word))) return null
  const sees = (path: string): boolean =>
    !closed.some((one) => one === path || path.startsWith(`${one}.`))
  return sentenceOf(sentence, values as JsonObject, { lang: locale, sees })
}

/** Other records take values from those of this table. */
const isOfRules = ({ fills, waits }: AskedView): boolean =>
  fills === true || waits === 'rules' || waits === 'standing'

/** `strong`: how many. */
export interface Paragraph {
  readonly strong?: string
  readonly text: string
}

/**
 * What becomes of others by it. `used`: how many records have a value of the row; null: nobody knows, or this person is
 * not to be told.
 */
export function aboutOthers(view: AskedView, used: number | null, locale: Locale): Paragraph {
  if (!isOfRules(view)) return { text: deleteText(locale, 'whole') }
  if (used === null) return { text: deleteText(locale, 'used_maybe') }
  const types = (view.appliesTo ?? [])
    .map((label) => labelText(label, locale, ''))
    .filter((name) => name !== '')
    .join(', ')
  return {
    strong: deleteText(locale, 'used_of', { n: used.toLocaleString(locale) }),
    text: deleteText(locale, types === '' ? 'used_rest_untold' : 'used_rest', { types }),
  }
}

const MOST_CHANGES = 5

/** What somebody else has changed, as far as the table shows it: a line for each column. */
export function changeLines(
  { columns }: AskedView,
  was: GridRow,
  now: GridRow,
  context: CellContext,
): readonly string[] {
  const { locale } = context
  const textOf = (row: GridRow, column: AskedView['columns'][number]): string =>
    cellText(cellView(row, column, context), context) ?? deleteText(locale, 'empty')
  const changes = columns.flatMap((column) => {
    const [from, to] = [textOf(was, column), textOf(now, column)]
    const name = labelText(column.name, locale, column.path)
    return from === to ? [] : [deleteText(locale, 'change', { column: name, from, to })]
  })
  if (changes.length === 0) return [deleteText(locale, 'unseen_change')]
  const rest = changes.length - MOST_CHANGES
  if (rest <= 0) return changes
  const more = deleteText(locale, 'more_changes', { n: rest.toLocaleString(locale) })
  return [...changes.slice(0, MOST_CHANGES), more]
}

const MOST_NAMED = 5
/** So many the server tells of at most, by their types: of a later type there may be some it has not come to. */
const MOST_TOLD = 20
const PARTS = ' / '

/** "W07" of "ISO-1 / SP-2 / W07"; where two of them would be called the same, what tells them apart as well. */
function shortNames(keys: readonly string[], under: string): readonly string[] {
  const last = keys.map((key) => key.split(PARTS).at(-1) ?? key)
  const start = `${under}${PARTS}`
  return keys.map((key, at) => {
    const short = last[at] ?? key
    const isOnly = last.filter((one) => one === short).length === 1
    return isOnly ? short : key.startsWith(start) ? key.slice(start.length) : key
  })
}

/** Which records keep it from being deleted: a line for all of them, and what to do. */
export function linkedLines(
  { linkers, hasHidden }: { readonly linkers: Linkers; readonly hasHidden: boolean },
  under: string,
  locale: Locale,
): readonly string[] {
  const say = (key: DeleteMessageKey, params: Readonly<Record<string, string>> = {}): string =>
    deleteText(locale, key, params)
  if (linkers.length === 0) return [say(hasHidden ? 'linked_hidden_only' : 'linked')]
  const types = [...Map.groupBy(linkers, ({ type }) => type).values()].map((some) => {
    const type = labelText(some[0]?.label ?? {}, locale, '')
    const keys = shortNames(
      some.flatMap(({ key }) => key ?? []),
      under,
    )
    const names = keys.slice(0, MOST_NAMED).join(', ')
    const isMore = names !== '' && some.length > Math.min(keys.length, MOST_NAMED)
    const all =
      names === ''
        ? say('linked_unnamed', { n: String(some.length) })
        : isMore
          ? say('linked_more', { names })
          : names
    return type === '' ? `${all}.` : say('linked_of', { type, names: all })
  })
  const told = [
    ...[say('linked'), ...types],
    ...(linkers.length >= MOST_TOLD ? [say('linked_maybe_more')] : []),
    ...(hasHidden ? [say('linked_hidden')] : []),
  ]
  return [told.join(' '), say('linked_settle')]
}

const REASONS: Readonly<Partial<Record<ErrorCode, DeleteMessageKey>>> = {
  forbidden: 'forbidden',
  project_archived: 'project_archived',
  setup_pending: 'setup_pending',
  type_not_ready: 'type_not_ready',
  service_busy: 'service_busy',
  rate_limited: 'service_busy',
  version_conflict: 'version_conflict',
  time_zone_unknown: 'time_zone_unknown',
  person_changed: 'person_changed',
}
export const reasonText = (code: ErrorCode, locale: Locale): string =>
  deleteText(locale, REASONS[code] ?? 'program_error')
