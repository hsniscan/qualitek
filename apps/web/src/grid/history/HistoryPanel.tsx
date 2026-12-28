import type { ReactElement } from 'react'
import { FullPanel } from '../FullPanel.tsx'
import { HistoryBody, type HistoryBodyProps } from './HistoryBody.tsx'
import { historyText } from './messages-history.ts'

export interface HistoryPanelProps extends HistoryBodyProps {
  /** The whole number of the record; empty: records of its type have none. */
  readonly number: string
  readonly onClose: () => void
}

/** The history of one record beside the table (decision 0029, section 5). */
export function HistoryPanel({ number, onClose, ...body }: HistoryPanelProps): ReactElement {
  const { locale } = body.context
  // As in the sheet of a cell: its number, and under it where it stands.
  const parts = number.split(' / ')
  const last = parts.at(-1) ?? ''
  const title =
    last === ''
      ? historyText(locale, 'title_plain')
      : historyText(locale, 'title', { number: last })
  return (
    <FullPanel
      {...{ title, onClose }}
      about={parts.slice(0, -1).join(' / ')}
      closeLabel={historyText(locale, 'close')}
      isAside
    >
      <HistoryBody {...body} />
    </FullPanel>
  )
}
