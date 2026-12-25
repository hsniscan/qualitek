import { Fragment, useLayoutEffect, useRef, useSyncExternalStore, type ReactElement } from 'react'
import { DoneIcon, InfoIcon, UndoIcon, WarningIcon } from '../ui/icons.tsx'
import type { Press, StandingRun } from './standing-run.ts'
import { stripOf, type Sentence, type Strip, type StripContext } from './strip-text.ts'

const ICONS = {
  info: <InfoIcon />,
  done: <DoneIcon />,
  warning: <WarningIcon />,
  busy: <span className="standing-busy" aria-hidden="true" />,
} as const satisfies Record<Strip['icon'], ReactElement>

const Said = ({ before, strong, after, isAside }: Sentence): ReactElement => (
  <span className={isAside === true ? 'standing-aside' : undefined}>
    {before}
    {strong === undefined ? null : <b>{strong}</b>}
    {after}
  </span>
)

const classOf = (strip: Strip | null): string =>
  strip === null ? 'standing' : strip.isWarning ? 'standing is-warning' : 'standing is-shown'

export interface StandingStripProps extends StripContext {
  readonly run: StandingRun
}

/**
 * Over a table of rules, for whoever puts them to the records that stand: how many of those would change, the button
 * that does it, and the one that undoes it. Its place is kept while there is nothing to say: the rows under it stay
 * where they are, whatever comes and goes here.
 */
export function StandingStrip({ run, ...context }: StandingStripProps): ReactElement {
  const strip = stripOf(context, useSyncExternalStore(run.subscribe, run.seen))
  const placeRef = useRef<HTMLDivElement>(null)
  const presses = strip?.presses ?? []
  const focused = useRef<Press | null>(null)
  const offered = presses.map(({ does }) => does).join(' ')

  // The button goes while somebody stands on it: they are not thrown to the start of the page. Nor onto the one that
  // comes in its place: it does something else.
  useLayoutEffect(() => {
    if (focused.current === null || offered.split(' ').includes(focused.current)) return
    focused.current = null
    placeRef.current?.focus()
  }, [offered])

  return (
    <div ref={placeRef} className={classOf(strip)} tabIndex={-1}>
      {strip === null ? null : ICONS[strip.icon]}
      <p role="status">
        {strip?.sentences.map((one, n) => (
          <Fragment key={n}>
            {n === 0 ? null : ' '}
            <Said {...one} />
          </Fragment>
        ))}
      </p>
      {presses.length === 0 ? null : (
        <div className="standing-presses">
          {presses.map(({ does, label, isLocked }) => (
            <button
              key={does}
              type="button"
              className={does === 'apply' ? 'button-primary' : 'button-secondary'}
              aria-disabled={isLocked || undefined}
              onFocus={() => {
                focused.current = does
              }}
              onBlur={() => {
                focused.current = null
              }}
              onKeyDown={(event) => {
                // A key that is held down is one press.
                if (event.key === 'Enter' && event.repeat) event.preventDefault()
              }}
              onClick={() => {
                // Also while it is locked: the run is to know that somebody still presses.
                run[does]()
              }}
            >
              {does === 'undo' ? <UndoIcon /> : null}
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
