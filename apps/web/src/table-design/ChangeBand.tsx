import { useId, type ReactElement } from 'react'
import { momentText } from '../grid/history/history-text.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { changeOf, type DesignSeen } from './design-run.ts'
import { sayDesign } from './messages-design.ts'

export interface ChangeBandProps {
  readonly locale: Locale
  readonly timeZone: string
  readonly seen: DesignSeen
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  /** `patchId`: of the change that is named here. */
  readonly onUndo: (patchId: string) => void
}

/** What was changed last, and the way to take it back. */
export function ChangeBand(props: ChangeBandProps): ReactElement | null {
  const { locale, timeZone, seen, isQuiet, onUndo } = props
  const { work } = seen
  const say = sayDesign(locale)
  const whyId = useId()
  const change = changeOf(seen)
  if (change === null) return null
  const { is, undo } = change
  const name = labelText(change.label, locale, '')
  const isUndoing = work === 'undoing'
  return (
    <div className={is === 'last' ? 'design-band is-last' : 'design-band is-done'}>
      <div>
        <p>
          <b>{say(is, { name })}</b>
        </p>
        {is === 'last' ? (
          <p>{momentText(undo?.at ?? '', locale, timeZone)}</p>
        ) : (
          <p>{say(is === 'added' ? 'added_text' : 'undone_text')}</p>
        )}
        {undo?.isUsed === true ? <p id={whyId}>{say('used')}</p> : null}
      </div>
      {undo === null ? null : (
        <button
          type="button"
          className={undo.isUsed ? 'button-secondary button-closed' : 'button-secondary'}
          // Not `disabled`: it can be reached with the keyboard, so that the reason is heard.
          aria-disabled={undo.isUsed || isQuiet || work !== null}
          aria-describedby={undo.isUsed ? whyId : undefined}
          onClick={() => {
            onUndo(undo.patchId)
          }}
        >
          {say(isUndoing ? 'undoing' : 'undo')}
        </button>
      )}
    </div>
  )
}
