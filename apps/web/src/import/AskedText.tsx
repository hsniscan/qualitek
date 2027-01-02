import type { ReactElement } from 'react'
import type { UndoCheckResponse } from '../api/imports-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { countText } from './words.ts'

// What is said of values that wait for a yes (decision 0034 §7). Apart from the lists: "Recent operations" says it too.

/** Under the numbers of a page that says what came of it. */
export function WaitsNow({
  t,
  locale,
  count,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly count: number
}): ReactElement | null {
  return count === 0 ? null : <p>{t('import_waits_now', { n: countText(count, locale) })}</p>
}

/** What the undoing of an upload leaves as it is, and what it takes back besides, before the person says yes. */
export function UndoTold({
  t,
  locale,
  changedSince,
  proposals,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly changedSince: number
  readonly proposals: UndoCheckResponse['proposals']
}): ReactElement {
  const { open, accepted, closed } = proposals ?? { open: 0, accepted: 0, closed: 0 }
  return (
    <>
      <p>{t('import_undo_all')}</p>
      {changedSince === 0 ? null : (
        <p>{t('import_undo_changed', { n: countText(changedSince, locale) })}</p>
      )}
      {open === 0 ? null : <p>{t('import_undo_open', { n: countText(open, locale) })}</p>}
      {accepted === 0 ? null : (
        <p>{t('import_undo_accepted', { n: countText(accepted, locale) })}</p>
      )}
      {closed === 0 ? null : <p>{t('import_undo_closed', { n: countText(closed, locale) })}</p>}
    </>
  )
}
