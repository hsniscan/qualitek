import type { ReactElement } from 'react'
import type { ProposalCounts } from '../api/proposals-schema.ts'
import type { TableView } from '../api/views-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { ClockIcon } from '../ui/icons.tsx'
import { recordName } from './proposals.ts'

export interface ProposalStripProps {
  readonly t: Translate
  readonly locale: Locale
  readonly view: TableView
  /** Null: not known, or not yet. */
  readonly counts: ProposalCounts | null
  readonly onOpen: () => void
}

/** Right over the table, for whoever may say yes or no: what waits for that (decision 232). Nothing waits: no strip. */
export function ProposalStrip(props: ProposalStripProps): ReactElement | null {
  const { t, locale, view, counts, onOpen } = props
  const { values, records } = counts?.toDecide ?? { values: 0, records: 0 }
  if (values === 0) return null
  const n = (count: number): string => count.toLocaleString(locale)
  const type = recordName(view, locale) ?? t('proposals_record')
  return (
    <div className="standing is-shown">
      <ClockIcon />
      <p role="status">{t('proposals_strip', { values: n(values), records: n(records), type })}</p>
      <div className="standing-presses">
        <button
          type="button"
          className="button-secondary"
          aria-haspopup="dialog"
          aria-label={t('proposals_open_name')}
          onClick={onOpen}
        >
          {t('proposals_open')}
        </button>
      </div>
    </div>
  )
}

/** "Önerilerim", for whoever has asked for a value, and for their colleagues (decision 234). */
export function OwnButton({
  t,
  locale,
  counts,
  onOpen,
}: Omit<ProposalStripProps, 'view'>): ReactElement | null {
  if (counts === null || Object.values(counts.own).every((count) => count === 0)) return null
  const { open } = counts.own
  const n = open.toLocaleString(locale)
  return (
    <button
      type="button"
      // No filter goes for it (filters/use-bar-room.ts).
      className="button-secondary keeps-word"
      aria-haspopup="dialog"
      aria-label={open === 0 ? undefined : t('proposals_own_n_name', { n })}
      onClick={onOpen}
    >
      {open === 0 ? t('proposals_own') : t('proposals_own_n', { n })}
    </button>
  )
}
