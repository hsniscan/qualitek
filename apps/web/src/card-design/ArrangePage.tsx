import { useId, type ReactElement } from 'react'
import type { CardDesign, DesignField } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { SortDownIcon, SortUpIcon } from '../ui/icons.tsx'
import { BoxCard } from './BoxCard.tsx'
import {
  GENERAL,
  isOpenBox,
  shownCard,
  type CardDraft,
  type ShownBox,
  type ShownTab,
} from './card-draft.ts'
import { boxText, tabText } from './card-text.ts'
import { FieldList } from './FieldList.tsx'
import { sayCardDesign } from './messages-card-design.ts'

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
  /** `name`: what the page calls it. */
  readonly onShift: (box: string, way: -1 | 1, name: string) => void
  readonly onEdit: (box: string, name: string) => void
  readonly onNew: (tab: string) => void
  readonly onEditTab: (tab: string, name: string) => void
}

/** The card as it is arranged here: its tabs, the boxes in them and their fields, and what is on nobody's card. */
export function ArrangePage(props: ArrangePageProps): ReactElement {
  const { locale, design, draft, chosen, isAsking, isQuiet, isStill } = props
  const { onChoose, onOff, onShift, onEdit, onNew, onEditTab } = props
  const say = sayCardDesign(locale)
  const card = shownCard(design, draft)
  const id = useId()
  const part = (name: string | number): string => `${id}-${String(name)}`
  const fields = (all: readonly DesignField[]): ReactElement => (
    <div inert={isStill}>
      <FieldList {...{ locale, chosen, onChoose }} fields={all} />
    </div>
  )
  /** These two have no page of their own: they are put elsewhere here. */
  const steps = (tab: ShownTab, at: number, { key }: ShownBox, name: string): ReactElement => (
    <span className="card-steps">
      {([-1, 1] as const).map((way) => {
        const isAtEnd = tab.boxes[at + way] === undefined
        const words = say(way === 1 ? 'down' : 'up', { name })
        return (
          <button
            key={way}
            type="button"
            className="columns-button"
            aria-label={words}
            title={words}
            // Not `disabled`: whoever has just moved it here keeps the focus.
            aria-disabled={isAtEnd}
            onClick={() => {
              if (!isAtEnd) onShift(key, way, name)
            }}
          >
            {way === 1 ? <SortDownIcon /> : <SortUpIcon />}
          </button>
        )
      })}
    </span>
  )
  return (
    <div className="card-arrange" inert={isAsking}>
      {card.tabs.map((tab, at) => (
        <section key={tab.key} aria-labelledby={part(at)}>
          <div className="card-tab-head">
            <h3 id={part(at)} data-tab={tab.key} tabIndex={-1}>
              {say('tab', { name: tabText(tab, locale) })}
            </h3>
            {tab.isEmpty ? <span className="card-about">{say('empty')}</span> : null}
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
          {tab.boxes.map((box, n) => {
            const name = boxText(box.key, box, locale)
            return (
              <BoxCard
                key={box.key}
                {...{ locale, box, isQuiet, isStill }}
                nameId={part(`${String(at)}-${String(n)}`)}
                steps={isOpenBox(box.key) ? steps(tab, n, box, name) : undefined}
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
      ))}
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
