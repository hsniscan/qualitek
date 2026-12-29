import { useId, type ReactElement, type ReactNode, type RefObject } from 'react'
import type { CardTab } from '../api/card-schemas.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { Box } from './Box.tsx'
import { tabCount } from './card-lines.ts'
import { CardBody, type CardBodyProps } from './CardBody.tsx'
import { CardTabs } from './CardTabs.tsx'
import { Coming } from './FieldBoxes.tsx'
import type { CardKit } from './kit.ts'
import type { CardMessageKey } from './messages-card.ts'
import type { CardNow } from './use-card.ts'
import { useKeptFocus } from './use-kept-focus.ts'

const OWN_TABS: Readonly<Record<string, CardMessageKey>> = {
  general: 'tab_general',
  links: 'tab_links',
  history: 'tab_history',
}

export interface CardContentProps extends Pick<
  CardBodyProps,
  'timeZone' | 'restoring' | 'version' | 'isSaving' | 'held'
> {
  readonly locale: Locale
  readonly onTab: (id: string) => void
  readonly kit: CardKit
  readonly now: CardNow
  /** Undefined: it is not known yet which there are. */
  readonly tab: CardTab | undefined
  readonly scrollRef: RefObject<HTMLDivElement | null>
  /** What was changed about the card a moment ago; over everything in it. */
  readonly strip: ReactNode
  /** What they were led to has no place on the card. */
  readonly isMissed: boolean
}

/** The tabs of the card and what stands under the one that is open. */
export function CardContent(props: CardContentProps): ReactElement {
  const { kit, now, tab, scrollRef, locale, onTab } = props
  const { timeZone, restoring, version, isSaving } = props
  const { layout, record, linked } = now
  const id = useId()
  const keptFocus = useKeptFocus(scrollRef)
  if (layout === null || tab === undefined)
    return (
      <div className="record-body" aria-busy="true">
        {props.strip}
        <Box>
          <Coming />
        </Box>
      </div>
    )
  const idOf = (name: string): { readonly tab: string; readonly panel: string } => ({
    tab: `${id} tab ${name}`.replaceAll(' ', '-'),
    panel: `${id} panel ${name}`.replaceAll(' ', '-'),
  })
  const tabs = layout.tabs.map((one) => {
    const own = OWN_TABS[one.id]
    const name = one.label === null && own !== undefined ? kit.say(own) : ''
    const count = tabCount(one, record, linked)
    return { id: one.id, name: labelText(one.label ?? {}, locale, name), count }
  })
  return (
    <>
      <CardTabs {...{ locale, tabs, idOf, onTab }} label={kit.say('tabs')} active={tab.id} />
      <div
        // Another tab begins at its top.
        key={tab.id}
        ref={scrollRef}
        role="tabpanel"
        id={idOf(tab.id).panel}
        aria-labelledby={idOf(tab.id).tab}
        aria-busy={record === null}
        tabIndex={0}
        className="record-body"
        {...keptFocus}
      >
        {props.strip}
        {props.isMissed ? (
          <p role="alert" className="record-stale">
            {kit.say('not_shown_here')}
          </p>
        ) : null}
        {now.isStale ? (
          <div role="alert" className="record-stale">
            <p>{kit.say('not_renewed')}</p>
            <button type="button" className="button-secondary" onClick={now.onRetry}>
              {kit.say('retry')}
            </button>
          </div>
        ) : null}
        <CardBody
          {...{ kit, layout, tab, now, timeZone, restoring, version, isSaving }}
          held={props.held}
        />
      </div>
    </>
  )
}

/** What is said where the record would be. */
export function CardProblem({
  kit,
  problem,
  onRetry,
}: {
  readonly kit: CardKit
  readonly problem: 'gone' | 'failed'
  readonly onRetry: () => void
}): ReactElement {
  return (
    <div className="record-body">
      <div role="alert" className="record-problem">
        <p>{kit.say(problem === 'gone' ? 'gone' : 'unread')}</p>
        {problem === 'gone' ? null : (
          <button type="button" className="button-secondary" onClick={onRetry}>
            {kit.say('retry')}
          </button>
        )}
      </div>
    </div>
  )
}
