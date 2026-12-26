import type { TableView } from '../api/views-client.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { binText, type BinMessageKey } from './messages-bin.ts'
import type { Back, Reason, RowStage } from './restoring-run.ts'

// The sentences under a deleted record, from what came of bringing it back (decision 0023, NK-3 §3).

const REASONS: Readonly<Partial<Record<Reason, BinMessageKey>>> = {
  key_taken: 'key_taken',
  target_deleted: 'target_deleted',
  saving: 'saving',
  deleted_again: 'deleted_again',
  unanswered: 'unanswered',
  person_changed: 'person_changed',
  forbidden: 'forbidden',
  not_found: 'not_found',
  project_archived: 'project_archived',
  setup_pending: 'setup_pending',
  type_not_ready: 'type_not_ready',
  // Of a restoring only its number can be wrong: the values stay as they were.
  validation_failed: 'does_not_fit',
  service_busy: 'busy',
  rate_limited: 'busy',
  time_zone_unknown: 'time_zone_unknown',
}

const backText = (back: Back, locale: Locale): string =>
  binText(locale, back.is === 'unknown' ? 'unknown' : (REASONS[back.reason] ?? 'program_error'))

/** Links that did not come back, by the columns they stand in. */
function lostText(
  { columns }: Pick<TableView, 'columns'>,
  lost: readonly string[],
  locale: Locale,
): string {
  const names = lost.map((field) => {
    const column =
      columns.find(({ path }) => path === field) ??
      columns.find(({ path }) => path.startsWith(`${field}.`))
    return column === undefined ? '' : labelText(column.name, locale, '')
  })
  return names.length === 0 || names.includes('')
    ? binText(locale, 'lost_unnamed')
    : binText(locale, 'lost', { names: names.join(', ') })
}

/** `isWrong`: it is still in the bin, or may be. Null: there is nothing to say. */
export function stageText(
  stage: RowStage | undefined,
  view: Pick<TableView, 'columns'>,
  locale: Locale,
): { readonly text: string; readonly isWrong: boolean } | null {
  switch (stage?.is) {
    case 'refused':
    case 'unknown':
      return { text: backText(stage, locale), isWrong: true }
    case 'sent':
      return stage.after === null ? null : { text: backText(stage.after, locale), isWrong: true }
    case 'there':
      return { text: binText(locale, 'there'), isWrong: false }
    case 'back':
      return stage.lost.length === 0
        ? null
        : { text: lostText(view, stage.lost, locale), isWrong: false }
    case undefined:
      return null
  }
}
