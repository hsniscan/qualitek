import { useId, type ReactElement } from 'react'
import { momentText } from '../grid/history/history-text.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { DesignSeen } from './design-run.ts'
import { sayDesign } from './messages-design.ts'

export interface ChangeBandProps {
  readonly locale: Locale
  readonly timeZone: string
  readonly seen: DesignSeen
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  readonly onUndo: () => void
}

/** What was changed last, and the way to take it back. */
export function ChangeBand(props: ChangeBandProps): ReactElement | null {
  const { locale, timeZone, seen, isQuiet, onUndo } = props
  const { done, design, work } = seen
  const say = sayDesign(locale)
  const whyId = useId()
  const undo = design?.undo ?? null
  if (done === null && undo === null) return null
  const name = labelText(done?.label ?? undo?.label ?? {}, locale, '')
  const isUndoing = work === 'undoing'
  return (
    <div className={done === null ? 'design-band is-last' : 'design-band is-done'}>
      <div>
        <p>
          <b>{say(done === null ? 'last' : done.was, { name })}</b>
        </p>
        {done === null ? (
          <p>{momentText(undo?.at ?? '', locale, timeZone)}</p>
        ) : (
          <p>{say(done.was === 'added' ? 'added_text' : 'undone_text')}</p>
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
          onClick={onUndo}
        >
          {say(isUndoing ? 'undoing' : 'undo')}
        </button>
      )}
    </div>
  )
}
