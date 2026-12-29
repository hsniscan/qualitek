import { useSyncExternalStore, type ReactElement } from 'react'
import { momentText } from '../grid/history/history-text.ts'
import type { Label } from '../grid/types.ts'
import { labelText } from '../ui/show.ts'
import type { CardRun, CardSeen } from './card-state.ts'
import { countsText, doneText, saidText, type Words } from './card-text.ts'
import { sayCardDesign } from './messages-card-design.ts'

interface UndoProps {
  readonly locale: Words['locale']
  readonly work: CardSeen['work']
  readonly isQuiet?: boolean
  readonly onUndo: () => void
}
function UndoButton({ locale, work, isQuiet = false, onUndo }: UndoProps): ReactElement {
  return (
    <button
      type="button"
      className="button-secondary"
      aria-disabled={isQuiet || work !== null}
      onClick={onUndo}
    >
      {sayCardDesign(locale)(work === 'undoing' ? 'undoing' : 'undo')}
    </button>
  )
}

/** Over the page: the last change of the project, where it was one of this card, and the way to take it back. */
export function LastChange(
  props: Words & {
    readonly seen: CardSeen
    readonly label: Label
    readonly timeZone: string
    readonly isQuiet: boolean
    readonly onUndo: (patchId: string) => void
  },
): ReactElement | null {
  const { locale, seen, label, timeZone, isQuiet, onUndo } = props
  const undo = seen.design?.undo ?? null
  const done = doneText(seen, label, locale)
  if (undo === null)
    return done === null ? null : (
      <div className="design-band is-done">
        <p>
          <b>{done}</b>
        </p>
      </div>
    )
  return (
    <div className="design-band is-last">
      <div>
        <p>
          <b>{sayCardDesign(locale)('last', { name: labelText(label, locale, '') })}</b>
        </p>
        <p>{momentText(undo.at, locale, timeZone)}</p>
      </div>
      <UndoButton
        {...{ locale, isQuiet }}
        work={seen.work}
        onUndo={() => {
          onUndo(undo.patchId)
        }}
      />
    </div>
  )
}

/** On the card, once it was saved: that it was, how much of it, and the way back; until the card is closed. */
export function SavedStrip(
  props: Words & { readonly run: CardRun; readonly label: Label },
): ReactElement | null {
  const { t, locale, run, label } = props
  const seen = useSyncExternalStore(run.subscribe, run.seen)
  const { done, said, isShut, isUnsettled } = seen
  const say = sayCardDesign(locale)
  const wrong = isShut
    ? say(isUnsettled ? 'locked_unknown' : 'locked')
    : said === null
      ? null
      : saidText(said, { t, locale })
  const text = doneText(seen, label, locale)
  if (wrong === null && (done === null || text === null)) return null
  const counts = done?.effect == null ? '' : countsText(done.effect, locale)
  return (
    <div className={wrong === null ? 'card-saved' : 'card-saved is-wrong'}>
      <div>
        {text === null ? null : (
          <p>
            <b>{text}</b>
          </p>
        )}
        {counts === '' ? null : <p>{counts}</p>}
        {wrong === null ? null : <p role="alert">{wrong}</p>}
      </div>
      {done?.was === 'arranged' && !isShut ? (
        <UndoButton
          {...{ locale }}
          work={seen.work}
          onUndo={() => {
            run.undo(done.patchId)
          }}
        />
      ) : null}
    </div>
  )
}
