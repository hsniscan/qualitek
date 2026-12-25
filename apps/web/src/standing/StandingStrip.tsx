import { useLayoutEffect, useRef, useSyncExternalStore, type ReactElement } from 'react'
import { DoneIcon, InfoIcon, UndoIcon, WarningIcon } from '../ui/icons.tsx'
import type { StandingRun } from './standing-run.ts'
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
  const isHeld = useRef(false)
  const hasButton = strip !== null && strip.press !== null

  // The button goes while somebody stands on it: they are not thrown to the start of the page.
  useLayoutEffect(() => {
    if (!hasButton && isHeld.current) placeRef.current?.focus()
    if (!hasButton) isHeld.current = false
  }, [hasButton])

  const press = strip?.press ?? null
  return (
    <div ref={placeRef} className={classOf(strip)} tabIndex={-1}>
      {strip === null ? null : ICONS[strip.icon]}
      <p role="status">
        {strip?.sentences.map((one, n) => (
          <Said key={n} {...one} />
        ))}
      </p>
      {press === null ? null : (
        <button
          type="button"
          className={press.does === 'apply' ? 'button-primary' : 'button-secondary'}
          aria-disabled={press.isLocked || undefined}
          onFocus={() => {
            isHeld.current = true
          }}
          onBlur={() => {
            isHeld.current = false
          }}
          onClick={() => {
            if (!press.isLocked) run[press.does]()
          }}
        >
          {press.does === 'undo' ? <UndoIcon /> : null}
          {press.label}
        </button>
      )}
    </div>
  )
}
