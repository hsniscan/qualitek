import type { ReactElement } from 'react'
import type { TableView } from '../api/views-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { WarningIcon } from '../ui/icons.tsx'
import type { LeftFilter } from './left-filter.ts'
import { nameOfPath, type LeftSum } from './leftovers.ts'

export interface LeftStripProps {
  readonly t: Translate
  readonly locale: Locale
  readonly view: TableView
  readonly sum: LeftSum | null
  /** The table shows only these. */
  readonly shown: LeftFilter | null
  readonly onOpen: () => void
  readonly onShowAll: () => void
}

/** Right over the table: what an upload left to look after (decision 0034 §9). Nothing left: no strip. */
export function LeftStrip(props: LeftStripProps): ReactElement | null {
  const { t, locale, view, sum, shown, onOpen, onShowAll } = props
  if (sum === null && shown === null) return null
  const n = (count: number, isOpen = false): string =>
    `${count.toLocaleString(locale)}${isOpen && sum?.more === true ? '+' : ''}`
  const parts =
    sum === null
      ? []
      : [
          ...(sum.undefined === 0 ? [] : [t('texts_n_undefined', { n: n(sum.undefined, true) })]),
          ...(sum.unfit === 0 ? [] : [t('texts_n_unfit', { n: n(sum.unfit, true) })]),
          ...(sum.doubtful === 0 ? [] : [t('texts_n_doubtful', { n: n(sum.doubtful) })]),
        ]
  const name = shown?.path == null ? null : nameOfPath(view, shown.path, locale)
  const only = shown?.kind === 'doubt' ? t('texts_only_doubtful') : t('texts_only')
  return (
    <div className="standing is-warning">
      <WarningIcon />
      <p role="status">
        {parts.length === 0 ? null : t('texts_strip', { parts: parts.join(', ') })}{' '}
        {shown === null ? null : name === null ? only : t('texts_only_of', { name })}
      </p>
      <div className="standing-presses">
        {shown === null ? null : (
          <button type="button" className="button-secondary" onClick={onShowAll}>
            {t('texts_show_all')}
          </button>
        )}
        {sum === null ? null : (
          <button
            type="button"
            className="button-secondary"
            aria-haspopup="dialog"
            onClick={onOpen}
          >
            {t('texts_open')}
          </button>
        )}
      </div>
    </div>
  )
}
