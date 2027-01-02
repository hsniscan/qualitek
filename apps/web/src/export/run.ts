import type { ApiError, ApiResult } from '../api/contract.ts'
import { EXPORT_ROWS, type ExportIds, type ExportRows } from '../api/export-schema.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { PageAsked } from '../api/records-client.ts'
import type { ConnectSheet, RemoteSheet } from './port.ts'
import type { SheetPlan } from './sheet.ts'

// One export (decision 0035 §1): which records, once; then their rows, a few at a time. When the rights or the
// definition change under way all of it is thrown away and begun anew, once. A file is given whole or not at all.

/** The server takes three questions of one person at a time; the table asks beside this. */
const AT_ONCE = 2
/** How often the server may say in a row that it has no place: about two minutes. */
const MOST_BUSY = 60
/** How often in a row no answer may come. */
const MOST_LOST = 3
const USUAL_WAIT_MS = 1_000
const SPREAD_MS = 500
const ATTEMPTS = 2

export type ExportQuestion = Pick<PageAsked, 'view' | 'saved' | 'filter' | 'search' | 'sort'>

export type ExportEnd =
  | {
      readonly kind: 'done'
      readonly file: Blob
      readonly rows: number
      /** Records that were deleted, or closed to this person, while it went on. */
      readonly gone: number
    }
  | { readonly kind: 'none' }
  | { readonly kind: 'too_many'; readonly count: number; readonly max: number }
  /** The rights or the definition changed, and then once more. */
  | { readonly kind: 'changed' }
  /** Null: the program or the memory failed. */
  | { readonly kind: 'failed'; readonly error: ApiError | null }
  | { readonly kind: 'given_up' }

export interface ExportSetup {
  readonly records: Pick<RecordsClient, 'exportIds' | 'exportRows'>
  readonly projectId: string
  /** As it is on screen; read again when it is another one by now. */
  readonly view: TableView
  readonly readView: () => Promise<ApiResult<TableView>>
  readonly questionOf: (view: TableView) => ExportQuestion
  /** Whether the view still asks for all that the person narrowed it by; what it lost would bring in every record. */
  readonly isSameQuestion: (view: TableView) => boolean
  readonly planOf: (view: TableView) => Omit<SheetPlan, 'fileMark'>
  readonly connect: ConnectSheet
  readonly signal: AbortSignal
  readonly onProgress: (done: number, total: number) => void
  /** Ends early when the signal does. */
  readonly wait?: (ms: number, signal: AbortSignal) => Promise<void>
}

const waited = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const end = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', end)
      resolve()
    }
    const timer = setTimeout(end, ms)
    signal.addEventListener('abort', end)
  })

/** What ends an export from within. */
class Stop extends Error {
  readonly end: ExportEnd | { readonly kind: 'renew'; readonly error?: ApiError }
  constructor(end: Stop['end']) {
    super(end.kind)
    this.end = end
  }
}

export async function runExport(setup: ExportSetup): Promise<ExportEnd> {
  let { view } = setup
  const isGivenUp = (): boolean => setup.signal.aborted
  for (let attempt = 1; ; attempt += 1) {
    /** A field the server does not know: one the view has lost since, or one that no file may have. */
    let unknown: ApiError | null
    try {
      return await attemptOf({ ...setup, view })
    } catch (error) {
      if (isGivenUp()) return { kind: 'given_up' }
      if (!(error instanceof Stop)) return { kind: 'failed', error: null }
      if (error.end.kind !== 'renew') return error.end
      unknown = error.end.error ?? null
      if (attempt === ATTEMPTS)
        return unknown === null ? { kind: 'changed' } : { kind: 'failed', error: unknown }
    }
    const before = view.stamp
    try {
      view = await answerTo(setup, setup.readView)
    } catch (error) {
      if (isGivenUp()) return { kind: 'given_up' }
      return error instanceof Stop && error.end.kind !== 'renew'
        ? error.end
        : { kind: 'failed', error: null }
    }
    if (unknown !== null && view.stamp === before) return { kind: 'failed', error: unknown }
    // It may be taken out no more, or not by the same filter.
    if (view.exports === null || !setup.isSameQuestion(view)) return { kind: 'changed' }
  }
}

/** Asks again while the server has no place, or the line fails for a moment. */
async function answerTo<T>(
  { signal, wait = waited }: Pick<ExportSetup, 'signal' | 'wait'>,
  ask: () => Promise<ApiResult<T>>,
): Promise<T> {
  let [busy, lost] = [0, 0]
  for (;;) {
    signal.throwIfAborted()
    const answer = await ask()
    signal.throwIfAborted()
    if (answer.ok) return answer.data
    const { code, retryAfterSeconds } = answer.error
    if (code === 'unknown_field') throw new Stop({ kind: 'renew', error: answer.error })
    if (code === 'service_busy') busy += 1
    else if (code === 'network_error') lost += 1
    if (!['service_busy', 'network_error'].includes(code) || busy > MOST_BUSY || lost > MOST_LOST)
      throw new Stop({ kind: 'failed', error: answer.error })
    const least = retryAfterSeconds === null ? USUAL_WAIT_MS : retryAfterSeconds * 1_000
    await wait(least + Math.random() * SPREAD_MS, signal)
  }
}

async function attemptOf(setup: ExportSetup): Promise<ExportEnd> {
  const { records, projectId, view, signal, onProgress } = setup
  const { recordType, stamp } = view
  const plan = setup.planOf(view)
  const columns = plan.columns.map(({ path }) => path)
  const sameOr = <T extends { readonly stamp: string }>(answer: T): T => {
    if (answer.stamp !== stamp) throw new Stop({ kind: 'renew' })
    return answer
  }
  const listed = await answerTo<ExportIds>(setup, () =>
    records.exportIds(projectId, recordType, { ...setup.questionOf(view), columns }, signal),
  )
  if (!listed.ok) return { kind: 'too_many', count: listed.count, max: listed.max }
  const { ids, fileMark } = sameOr(listed)
  if (ids.length === 0) return { kind: 'none' }
  onProgress(0, ids.length)

  let sheet: RemoteSheet | null = null
  const ends = new AbortController()
  const whileOn = AbortSignal.any([signal, ends.signal])
  const ask = (from: number): Promise<ExportRows> => {
    const some = ids.slice(from, from + EXPORT_ROWS)
    const answer = answerTo({ ...setup, signal: whileOn }, () =>
      records.exportRows(projectId, recordType, { ids: some, columns }, whileOn),
    )
    // The one before it may fail first; then nobody waits for this one.
    answer.catch(() => undefined)
    return answer
  }
  try {
    sheet = setup.connect({ ...plan, fileMark })
    const flying: Promise<ExportRows>[] = []
    let [next, rows] = [0, 0]
    for (let at = 0; at < ids.length; at += EXPORT_ROWS) {
      for (; flying.length < AT_ONCE && next < ids.length; next += EXPORT_ROWS)
        flying.push(ask(next))
      const answer = sameOr(await (flying.shift() as Promise<ExportRows>))
      await sheet.add(answer.rows)
      signal.throwIfAborted()
      rows += answer.rows.length
      onProgress(Math.min(at + EXPORT_ROWS, ids.length), ids.length)
    }
    if (rows === 0) return { kind: 'none' }
    const file = await sheet.end()
    signal.throwIfAborted()
    return { kind: 'done', file, rows, gone: ids.length - rows }
  } finally {
    ends.abort()
    sheet?.close()
  }
}
