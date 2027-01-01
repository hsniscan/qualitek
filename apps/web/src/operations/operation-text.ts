import type { RecentOperation, RecentRun } from '../api/operations-client.ts'
import type { RevertedOperation } from '../api/records-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import type { Tone } from '../ui/parts.tsx'
import { formatMoment } from '../ui/show.ts'

// What a row of "Son işlemler" says. Whether an upload was undone is read from the upload alone (decision 0034 §2).

interface Texts {
  readonly t: Translate
  readonly locale: Locale
}
interface Status {
  readonly tone: Tone
  readonly text: string
}

const KINDS: Readonly<Record<string, MessageKey>> = {
  import: 'operation_import',
  bulk_edit: 'operation_bulk_edit',
  rule_apply: 'operation_rule_apply',
  revert: 'operation_revert',
}

export function operationName({ kind, import: run }: RecentOperation, t: Translate): string {
  const file = run?.fileName ?? null
  if (file !== null) return t('operation_import_file', { file })
  return t(KINDS[kind] ?? 'operation_other')
}

export function actorName({ actor }: RecentOperation, t: Translate): string {
  if (actor === null) return t('operation_by_nobody')
  return 'other' in actor ? t('operation_by_other') : actor.name
}

function runCounts({ status, counts }: RecentRun, { t, locale }: Texts): readonly string[] | null {
  if (counts === null) return null
  const n = (value: number): string => value.toLocaleString(locale)
  const { planned, opened, changed, refused } = counts
  // the list has it for the company it opened
  if (opened + changed + refused === 0) return [t('operation_run_nothing')]
  if (status === 'writing' || status === 'stopped')
    return [t('operation_run_part', { n: n(opened + changed), m: n(planned) })]
  return [
    t('operation_run_opened', { n: n(opened) }),
    t('operation_run_changed', { n: n(changed) }),
    ...(refused === 0 ? [] : [t('operation_run_refused', { n: n(refused) })]),
  ]
}

/** What the upload says of the whole file, for whoever is told of it; otherwise the records the person sees. */
export function countsText({ records, import: run }: RecentOperation, texts: Texts): string {
  const { t, locale } = texts
  const ofRun = run === null ? null : runCounts(run, texts)
  if (ofRun !== null) return ofRun.join(t('list_separator'))
  if (records === 1) return t('operation_records_one')
  return t('operation_records_other', { n: records.toLocaleString(locale) })
}

/** Who did it, when, and with how many records: the same words in its row and where it is asked to be undone. */
export function operationFacts(
  operation: RecentOperation,
  { timeZone, ...texts }: Texts & { readonly timeZone: string },
): string {
  const { t, locale } = texts
  return [
    actorName(operation, t),
    formatMoment(operation.at, locale, timeZone),
    countsText(operation, texts),
  ].join(t('list_separator'))
}

const RUN_STATUS = {
  writing: { tone: 'neutral', key: 'operation_run_writing' },
  done: { tone: 'ok', key: 'operation_run_done' },
  stopped: { tone: 'neutral', key: 'operation_run_stopped' },
  undoing: { tone: 'neutral', key: 'operation_run_undoing' },
  undone: { tone: 'neutral', key: 'operation_reverted' },
} as const satisfies Record<RecentRun['status'], { tone: Tone; key: MessageKey }>

/** Null: there is nothing to say besides that it was done. */
export function operationStatus(
  { state, import: run }: RecentOperation,
  t: Translate,
): Status | null {
  if (run === null)
    return state === 'reverted' ? { tone: 'neutral', text: t('operation_reverted') } : null
  if (run.isStale && run.status === 'writing')
    return { tone: 'pending', text: t('operation_run_half') }
  if (run.isStale && run.status === 'undoing')
    return { tone: 'pending', text: t('operation_run_undoing_half') }
  const { tone, key } = RUN_STATUS[run.status]
  return { tone, text: t(key) }
}

/** What came of undoing it, those that stayed included. */
export function undoneText(
  { operationId, reverted, skipped, replayed }: UndoAnswer,
  { t, locale }: Texts,
): string {
  // the answer to the first request was lost, and what stayed is no longer known
  if (replayed === true) return t('operation_undone_lost')
  const kept = new Set(skipped.map(({ id }) => id)).size
  const n = (value: number): string => value.toLocaleString(locale)
  let done = t('operation_undone_other', { n: n(reverted) })
  if (operationId === null || reverted === 0) done = t('operation_undone_none')
  else if (reverted === 1) done = t('operation_undone_one')
  if (kept === 0) return done
  const stayed = kept === 1 ? t('operation_kept_one') : t('operation_kept_other', { n: n(kept) })
  return `${done} ${stayed}`
}
export type UndoAnswer = Pick<RevertedOperation, 'operationId' | 'reverted' | 'skipped'> & {
  readonly replayed?: true | undefined
}
