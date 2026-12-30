import { useId, useMemo, type ReactElement } from 'react'
import type { CardDesign, DesignField } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { LIST, ROW } from '../table-design/use-row-drag.ts'
import { BoxCard, Grip, Steps } from './BoxCard.tsx'
import type { Place } from './box-draft.ts'
import { GENERAL, shownCard, type CardDraft } from './card-draft.ts'
import { boxText, tabText } from './card-text.ts'
import { FieldList } from './FieldList.tsx'
import { sayCardDesign } from './messages-card-design.ts'
import { useBoxPlaces } from './use-box-places.ts'

export interface ArrangePageProps {
  readonly locale: Locale
  readonly design: CardDesign
  readonly draft: CardDraft
  readonly chosen: readonly string[]
  /** It is asked where the chosen ones go: until then nothing else is done here. */
  readonly isAsking: boolean
  /** For a moment no page is opened from here: what is pressed was meant for the one before. */
  readonly isQuiet: boolean
  /** Nor is anything else done: what was pressed there lay over the card itself. */
  readonly isStill: boolean
  readonly onChoose: (name: string, isChosen: boolean) => void
  readonly onOff: (box: string, isOff: boolean) => void
  /** Says whether it was done. */
  readonly onPut: (box: string, place: Place) => boolean
  /** The same for a tab, to the right of that one. */
  readonly onPutTab: (tab: string, after: string) => boolean
  /** `name`: what the page calls it. */
  readonly onEdit: (box: string, name: string) => void
  readonly onNew: (tab: string) => void
  readonly onEditTab: (tab: string, name: string) => void
}

/** The card as it is arranged here: its tabs, the boxes in them and their fields, and what is on nobody's card. */
export function ArrangePage(props: ArrangePageProps): ReactElement {
  const { locale, design, draft, chosen, isAsking, isQuiet, isStill } = props
  const { onChoose, onOff, onPut, onPutTab, onEdit, onNew, onEditTab } = props
  const say = sayCardDesign(locale)
  const card = useMemo(() => shownCard(design, draft), [design, draft])
  const { rootRef, isDragging, placeOf, placeOfTab, lineIn } = useBoxPlaces({
    ...{ tabs: card.tabs, isShut: isQuiet || isAsking, onPut, onPutTab },
  })
  const id = useId()
  const part = (name: string | number): string => `${id}-${String(name)}`
  const fields = (all: readonly DesignField[]): ReactElement => (
    <div inert={isStill}>
      <FieldList {...{ locale, chosen, onChoose }} fields={all} />
    </div>
  )
  return (
    <div
      ref={rootRef}
      className={isDragging ? 'card-arrange is-dragging' : 'card-arrange'}
      inert={isAsking}
    >
      {card.tabs.map((tab, at) => {
        const place = placeOfTab(tab.key)
        const label = say('move_tab', { name: tabText(tab, locale) })
        const className = `card-tab${lineIn(tab.key)}${place?.dragged ?? ''}`
        return (
          <section
            key={tab.key}
            {...{ [LIST]: tab.key, ...(place === null ? {} : { [ROW]: tab.key }) }}
            className={className}
            aria-labelledby={part(at)}
          >
            <div className="card-tab-head">
              <div className="card-tab-name">
                {place === null ? null : <Grip {...{ locale, label, place, isQuiet }} />}
                <h3 id={part(at)} data-tab={tab.key} tabIndex={-1}>
                  {say('tab', { name: tabText(tab, locale) })}
                </h3>
                {tab.isEmpty ? <span className="card-about">{say('empty')}</span> : null}
              </div>
              {tab.key === GENERAL ? null : (
                <button
                  type="button"
                  className="button-quiet"
                  aria-label={say('edit_tab_name', { name: tabText(tab, locale) })}
                  aria-disabled={isQuiet}
                  onClick={() => {
                    onEditTab(tab.key, tabText(tab, locale))
                  }}
                >
                  {say('edit')}
                </button>
              )}
              <button
                type="button"
                className="button-quiet card-add"
                aria-label={say('add_box_name', { name: tabText(tab, locale) })}
                aria-disabled={isQuiet}
                onClick={() => {
                  onNew(tab.key)
                }}
              >
                {say('add_box')}
              </button>
            </div>
            {place === null ? null : <Steps {...{ locale, label, place }} />}
            {tab.boxes.map((box, n) => {
              const name = boxText(box.key, box, locale)
              return (
                <BoxCard
                  key={box.key}
                  {...{ locale, box, isQuiet, isStill }}
                  nameId={part(`${String(at)}-${String(n)}`)}
                  place={placeOf(box.key)}
                  onOff={(isOff) => {
                    onOff(box.key, isOff)
                  }}
                  onEdit={() => {
                    onEdit(box.key, name)
                  }}
                >
                  {fields(box.fields)}
                </BoxCard>
              )
            })}
          </section>
        )
      })}
      {card.hidden.length === 0 ? null : (
        <section aria-labelledby={part('hidden')}>
          <div className="card-tab-head">
            <h3 id={part('hidden')}>{say('hidden')}</h3>
          </div>
          <div className="card-box">
            <p className="card-table-text">{say('hidden_text')}</p>
            {fields(card.hidden.filter(({ table }) => table !== true))}
          </div>
        </section>
      )}
    </div>
  )
}
