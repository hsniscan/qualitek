import type { ReactElement } from 'react'
import type { CellContext } from '../grid/cell-value.ts'
import { SILENT } from '../texts/bind/bind-run.ts'
import { LEFT_OUT, type DecideState } from './decide-run.ts'
import { windowText, type WindowKey } from './messages-windows.ts'
import { whyText } from './window-props.ts'

type Is = 'accept' | 'reject'

export function outcomeTitle(
  is: Is,
  { phase, reason, answered, total, undone }: DecideState,
): WindowKey {
  if (phase === 'deciding') return is === 'accept' ? 'accepting_title' : 'rejecting_title'
  if (phase === 'undoing') return 'undoing_title'
  if (phase === 'undone')
    return undone !== null && undone.reverted === 0 && undone.kept > 0
      ? 'not_undone_title'
      : 'undone_title'
  if (reason !== null || answered < total) return 'half_title'
  return is === 'accept' ? 'accepted_title' : 'rejected_title'
}

/** What came of it, in numbers, and why of what was left as it is. */
export function DecideOutcome({
  is,
  state,
  context,
  record,
}: {
  readonly is: Is
  readonly state: DecideState
  readonly context: CellContext
  /** What the project calls a record. */
  readonly record: string
}): ReactElement {
  const { locale } = context
  const say = (
    key: WindowKey,
    count?: number,
    more: Readonly<Record<string, string>> = {},
  ): string =>
    windowText(locale, key, {
      ...(count === undefined ? {} : { n: count.toLocaleString(locale) }),
      ...more,
    })
  const { done, already, answered, total, leftOut, reason, undone, undoReason } = state
  const { isUnsure, canGoOn } = state
  if (undone !== null) {
    const { reverted, kept } = undone
    return (
      <div role="status">
        {reverted === 0 ? null : <p>{say('undone', reverted, { type: record })}</p>}
        {kept === 0 ? null : <p>{say('undone_kept', kept, { type: record })}</p>}
        {reverted + kept === 0 ? <p>{say('undone_before')}</p> : null}
      </div>
    )
  }
  const isAccept = is === 'accept'
  const missed = LEFT_OUT.filter((why) => leftOut[why] > 0)
  const count = missed.reduce((sum, why) => sum + leftOut[why], 0)
  const why = missed.map((one) => say(`left_${one}`, leftOut[one])).join(', ')
  return (
    <>
      <div role="status">
        {done > 0 ? <p>{say(isAccept ? 'written' : 'rejected', done)}</p> : null}
        {/* Not while more may have been done than anybody knows. */}
        {done === 0 && already === 0 && !isUnsure ? (
          <p>{say(isAccept ? 'written_none' : 'rejected_none')}</p>
        ) : null}
        {already === 0 ? null : <p>{say('already', already)}</p>}
        {count === 0 ? null : (
          <p>{say(isAccept ? 'not_written' : 'not_rejected', count, { why })}</p>
        )}
        {answered < total && !isUnsure ? <p>{say('not_reached', total - answered)}</p> : null}
      </div>
      {reason === null ? null : (
        <div role="alert">
          {SILENT.has(reason) ? null : <p>{whyText(reason, context)}</p>}
          {isUnsure ? (
            <p>
              {say('unsure')}
              {canGoOn ? ` ${say('unsure_again')}` : null}
            </p>
          ) : null}
        </div>
      )}
      {undoReason === null ? null : (
        <p role="alert">
          {SILENT.has(undoReason)
            ? say('undo_unsure')
            : `${say('undo_failed')} ${whyText(undoReason, context)}`}
        </p>
      )}
    </>
  )
}
