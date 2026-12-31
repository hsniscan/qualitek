import { useId, type ReactElement } from 'react'
import { momentText } from '../grid/history/history-text.ts'
import type { Locale } from '../messages.ts'
import { changeOf, type ChangeShown, type DesignSeen } from './design-state.ts'
import { afterText, changeText } from './design-text.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'

export interface ChangeBandProps {
  readonly locale: Locale
  readonly timeZone: string
  readonly seen: DesignSeen
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  /** `patchId`: of the change that is named here. */
  readonly onUndo: (patchId: string) => void
  /** `place`: of the column that is named here. */
  readonly onRemove: (place: string) => void
}

/** Why it cannot be taken back, and what can be done instead. */
function usedKey({ kind, remove, undo }: ChangeShown): DesignMessageKey {
  if (kind === 'options') return 'options_used'
  if (kind === 'places') return 'places_used'
  if (undo?.isInGroup === true) return 'group_used'
  return remove === null ? 'used' : 'used_remove'
}

/** What was changed last, and the way to take it back. */
export function ChangeBand(props: ChangeBandProps): ReactElement | null {
  const { locale, timeZone, seen, isQuiet, onUndo, onRemove } = props
  const { work } = seen
  const say = sayDesign(locale)
  const whyId = useId()
  const change = changeOf(seen)
  if (change === null) return null
  const { is, kind, undo, remove } = change
  const after = afterText(change, locale)
  const isUndoing = work === 'undoing'
  return (
    <div className={is === 'last' ? 'design-band is-last' : 'design-band is-done'}>
      <div>
        <p>
          <b>{changeText(change, locale)}</b>
        </p>
        {after === '' || (is === 'last' && kind !== 'arrange') ? null : <p>{after}</p>}
        {is === 'last' ? <p>{momentText(undo?.at ?? '', locale, timeZone)}</p> : null}
        {undo?.isUsed === true ? (
          <p id={whyId}>{say(usedKey(change))}</p>
        ) : undo?.isKept === true ? (
          <p>{say('options_undo_kept')}</p>
        ) : null}
      </div>
      {undo === null ||
      ((kind === 'options' || kind === 'places') && undo.isUsed) ||
      undo.isKept === true ? null : remove !== null ? (
        <button
          type="button"
          className="button-secondary"
          aria-disabled={isQuiet || work !== null}
          onClick={() => {
            onRemove(remove)
          }}
        >
          {say('remove')}
        </button>
      ) : (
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
