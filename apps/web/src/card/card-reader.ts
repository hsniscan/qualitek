import type { CardLayout, CardRecord, LinkedAsked, LinkedRecords } from '../api/card-schemas.ts'
import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type {
  FieldOptions,
  OptionsAsked,
  RecordHistory,
  RecordsClient,
} from '../api/records-client.ts'
import { askPatiently } from '../modules/patience.ts'
import type { Lane } from '../modules/request-lane.ts'
import type { CardAt } from '../routing/routing.ts'

export type { CardAt } from '../routing/routing.ts'

/**
 * What came of a question. `gone`: this person does not see the record, or there is none; the table need not be read
 * again for that. `outdated`: it was read with other rights than the table. `again`: the list has no such place any more.
 */
export type CardAnswer<T> =
  | { readonly kind: 'read'; readonly data: T }
  | { readonly kind: 'gone' | 'failed' | 'outdated' | 'again' }

/** Null, of every answer: nobody waits for it any more. */
type Asked<T> = Promise<CardAnswer<T> | null>
type IsWanted = () => boolean

export interface CardReader {
  /** Who is signed in on this page. */
  readonly person: string
  readonly projectId: string
  readonly layout: (type: string, isWanted: IsWanted) => Asked<CardLayout>
  readonly record: (at: CardAt, isWanted: IsWanted) => Asked<CardRecord>
  readonly linked: (at: CardAt, isWanted: IsWanted, page?: LinkedAsked) => Asked<LinkedRecords>
  readonly history: (at: CardAt, isWanted: IsWanted, before?: string) => Asked<RecordHistory>
  /** What a field of a record of the type can be set to. */
  readonly options: (type: string, asked: OptionsAsked, isWanted: IsWanted) => Asked<FieldOptions>
  /** The rights or the definition have changed: the table is read again, and this reader with it. */
  readonly onOutdated: () => void
  /** The answers are for somebody else. */
  readonly onOtherPerson: () => void
}

export interface CardReaderOptions extends Pick<
  CardReader,
  'person' | 'projectId' | 'onOutdated' | 'onOtherPerson'
> {
  readonly records: Pick<
    RecordsClient,
    'card' | 'cardRecord' | 'linkedRecords' | 'recordHistory' | 'options'
  >
  /** Of the definition the table on screen is drawn from. */
  readonly stamp: string
  /** The place of all questions but lists (session/write-desk.ts). */
  readonly lane: Lane
}

const GONE: ReadonlySet<ErrorCode> = new Set(['not_found', 'forbidden'])

/** Reads cards beside one reading of a table (decision 0032, part B): another reading of it is another reader. */
export function createCardReader(options: CardReaderOptions): CardReader {
  const { records, projectId, stamp, lane, person, onOutdated, onOtherPerson } = options
  const layouts = new Map<string, CardLayout>()

  async function ask<T extends { readonly stamp: string }>(
    question: () => Promise<ApiResult<T>>,
    isWanted: IsWanted,
    isFurther = false,
  ): Asked<T> {
    const result = await askPatiently(() => lane.run(question, { isWanted, first: true }), isWanted)
    if (result === null) return null
    if (result.ok)
      return result.data.stamp === stamp
        ? { kind: 'read', data: result.data }
        : { kind: 'outdated' }
    const { code } = result.error
    if (GONE.has(code)) return { kind: 'gone' }
    if (code !== 'validation_failed') return { kind: 'failed' }
    // Of the first page only the record can be wrong: what is no id at all is like one that is not there.
    return { kind: isFurther ? 'again' : 'gone' }
  }

  return {
    ...{ person, projectId, onOutdated, onOtherPerson },
    layout: (type, isWanted) => {
      const known = layouts.get(type)
      if (known !== undefined) return Promise.resolve({ kind: 'read', data: known })
      return ask(async () => {
        // By its turn another record of the type may have brought it.
        const kept = layouts.get(type)
        if (kept !== undefined) return { ok: true, data: kept }
        const result = await records.card(projectId, type)
        if (result.ok && result.data.stamp === stamp) layouts.set(type, result.data)
        return result
      }, isWanted)
    },
    record: ({ type, id }, isWanted) =>
      ask(() => records.cardRecord(projectId, type, id), isWanted),
    linked: ({ type, id }, isWanted, page) =>
      ask(() => records.linkedRecords(projectId, type, id, page), isWanted, page !== undefined),
    options: (type, asked, isWanted) =>
      ask(() => records.options(projectId, type, asked), isWanted),
    history: ({ type, id }, isWanted, before) =>
      ask(
        () => records.recordHistory(projectId, type, id, before === undefined ? {} : { before }),
        isWanted,
        before !== undefined,
      ),
  }
}
