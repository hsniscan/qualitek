import { useContext, type ReactElement } from 'react'
import { ClockIcon } from '../../ui/icons.tsx'
import { OpenWaiting } from '../marks/open-waiting.ts'
import type { WaitsNoteProps } from '../writing.ts'
import { cellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'

/**
 * What waits for a yes in the cell (decision 0034 §7): whoever asked for it takes it back here, and whoever decides goes
 * on to the list. Null: nothing waits there.
 */
export function WaitsNote(props: WaitsNoteProps): ReactElement | null {
  const { context, column, record, onLeave, onBack } = props
  const { t, locale } = context
  const open = useContext(OpenWaiting)
  const writes = cellWrites(props.writes)
  const waits = writes.waitsAt(record, column)
  if (waits.length === 0) return null
  const own = waits.find(({ isOwn }) => isOwn)
  const isDecided = waits.some(({ canDecide }) => canDecide)
  const isOutrun = waits.every(({ isChanged }) => isChanged)
  const next = isOutrun
    ? isDecided
      ? 'waits_outrun_decide'
      : 'waits_outrun'
    : isDecided
      ? 'waits_decide'
      : 'waits_main'
  return (
    <div className="waits-note">
      <p className="waits-what">
        <ClockIcon />
        <span>{writes.waitsText(column, waits)}</span>
      </p>
      {own === undefined && !isDecided ? <p>{cellsText(locale, 'waits_colleague')}</p> : null}
      <p>{cellsText(locale, next)}</p>
      {own === undefined ? null : (
        <button
          type="button"
          className="waits-act"
          onClick={() => {
            const { store, view } = writes
            store.withdraw({ view, id: own.id, record: record.id, path: column.path })
            onBack?.()
          }}
        >
          {cellsText(locale, 'waits_back')}
        </button>
      )}
      {!isDecided || open === null ? null : (
        <button
          type="button"
          className="waits-act"
          aria-haspopup="dialog"
          onClick={() => {
            onLeave?.()
            open()
          }}
        >
          {t('proposals_open')}
        </button>
      )}
    </div>
  )
}
