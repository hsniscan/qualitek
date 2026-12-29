import { useId, type ReactElement } from 'react'
import type { CardDesign } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { groupsFor } from './box-draft.ts'
import { boxesIn, GENERAL, shownCard, type CardDraft } from './card-draft.ts'
import { boxText, tabText } from './card-text.ts'
import { FieldList } from './FieldList.tsx'
import { sayCardDesign, sayCount } from './messages-card-design.ts'

export interface FieldPickProps {
  readonly locale: Locale
  readonly design: CardDesign
  readonly draft: CardDraft
  /** The box they are for; null: a new one. */
  readonly box: string | null
  readonly chosen: readonly string[]
  /** For a moment nothing is chosen: the page has come to lie where something else was pressed. */
  readonly isQuiet: boolean
  readonly onChange: (chosen: readonly string[]) => void
}

/** What shall be seen under a box: every field of the card, by the box it is in now. */
export function FieldPick(props: FieldPickProps): ReactElement {
  const { locale, design, draft, box: key, chosen, isQuiet, onChange } = props
  const say = sayCardDesign(locale)
  const id = useId()
  const card = shownCard(design, draft)
  const shown = new Map(boxesIn(card).map((box) => [box.key, box]))
  return (
    <section className="card-pick" inert={isQuiet} aria-labelledby={id}>
      <div className="card-tab-head">
        <h3 id={id}>{say('pick')}</h3>
        <span className="card-about">{sayCount(locale, 'picked', chosen.length)}</span>
      </div>
      {groupsFor(design, draft, key).map((group, n) => {
        const { box } = group
        const place = card.tabs.find((one) => one.key === group.tab)
        const about = [
          ...(box !== null && box.key === key ? [say('here_now')] : []),
          ...(place === undefined || place.key === GENERAL
            ? []
            : [say('tab', { name: tabText(place, locale) })]),
          ...(box?.isOff === true ? [say('off')] : []),
        ].join(', ')
        const nameId = `${id}-${String(n)}`
        return (
          <section key={box?.key ?? 'hidden'} className="card-box" aria-labelledby={nameId}>
            <div className="card-box-name">
              <h4 id={nameId}>
                {box === null
                  ? say('hidden')
                  : boxText(box.key, shown.get(box.key) ?? { label: null }, locale)}
              </h4>
              {about === '' ? null : <span className="card-about">{about}</span>}
            </div>
            <FieldList
              {...{ locale, chosen, fields: group.fields }}
              onChoose={(one, isIn) => {
                onChange(isIn ? [...chosen, one] : chosen.filter((other) => other !== one))
              }}
            />
          </section>
        )
      })}
    </section>
  )
}
