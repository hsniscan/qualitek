import { useId, type ReactElement } from 'react'
import type { CardDesign, DesignField } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { SortDownIcon, SortUpIcon } from '../ui/icons.tsx'
import { BoxSwitch } from './BoxSwitch.tsx'
import { isOpenBox, shownCard, type CardDraft, type ShownBox, type ShownTab } from './card-draft.ts'
import { boxText, tabText } from './card-text.ts'
import { FieldList } from './FieldList.tsx'
import { sayCardDesign, sayCount } from './messages-card-design.ts'

export interface ArrangePageProps {
  readonly locale: Locale
  readonly design: CardDesign
  readonly draft: CardDraft
  readonly chosen: readonly string[]
  /** It is asked where the chosen ones go: until then nothing else is done here. */
  readonly isAsking: boolean
  /** For a moment no page is opened from here: what is pressed was meant for the one before. */
  readonly isQuiet: boolean
  readonly onChoose: (name: string, isChosen: boolean) => void
  readonly onOff: (box: string, isOff: boolean) => void
  /** `name`: what the page calls it. */
  readonly onShift: (box: string, way: -1 | 1, name: string) => void
  readonly onEdit: (box: string, name: string) => void
  readonly onNew: (tab: string) => void
}

/** The card as it is arranged here: its tabs, the boxes in them and their fields, and what is on nobody's card. */
export function ArrangePage(props: ArrangePageProps): ReactElement {
  const { locale, design, draft, chosen, isAsking, isQuiet } = props
  const { onChoose, onOff, onShift, onEdit, onNew } = props
  const say = sayCardDesign(locale)
  const card = shownCard(design, draft)
  const id = useId()
  const part = (name: string | number): string => `${id}-${String(name)}`
  const fields = (all: readonly DesignField[]): ReactElement => (
    <FieldList {...{ locale, chosen, onChoose }} fields={all} />
  )
  const about = ({ key, isOff, isTable, isEmpty, fields: own }: ShownBox): string =>
    [
      ...(isTable ? [say('table')] : []),
      // What is in it is not drawn.
      ...(isOff && !isTable && key !== 'rest' && own.length > 0
        ? [sayCount(locale, 'off_about', own.length)]
        : []),
      ...(isEmpty ? [say('empty')] : []),
      ...(own.length === 0 && isOpenBox(key) ? [say('empty_now')] : []),
      ...(own.length > 0 && key === 'rest' ? [sayCount(locale, 'rest_about', own.length)] : []),
      ...(own.length > 0 && key === 'custom' ? [say('custom_about')] : []),
      ...(isOff ? [say('off')] : []),
    ].join(', ')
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
            <h3 id={part(at)}>{say('tab', { name: tabText(tab, locale) })}</h3>
            {tab.isEmpty ? <span className="card-about">{say('empty')}</span> : null}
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
            const nameId = part(`${String(at)}-${String(n)}`)
            const said = about(box)
            const name = boxText(box.key, box, locale)
            return (
              <section
                key={box.key}
                data-box={box.key}
                tabIndex={-1}
                className={box.isOff || box.isEmpty ? 'card-box is-faint' : 'card-box'}
                aria-labelledby={nameId}
              >
                <div className="card-box-head">
                  <div className="card-box-name">
                    <h4 id={nameId}>{name}</h4>
                    {said === '' ? null : <span className="card-about">{said}</span>}
                  </div>
                  {isOpenBox(box.key) ? steps(tab, n, box, name) : null}
                  {box.key === 'custom' ? null : (
                    <BoxSwitch
                      {...{ locale, name }}
                      isOff={box.isOff}
                      onOff={(isOff) => {
                        onOff(box.key, isOff)
                      }}
                    />
                  )}
                  {isOpenBox(box.key) ? null : (
                    <button
                      type="button"
                      className="button-quiet"
                      aria-label={say('edit_name', { name })}
                      aria-disabled={isQuiet}
                      onClick={() => {
                        onEdit(box.key, name)
                      }}
                    >
                      {say('edit')}
                    </button>
                  )}
                </div>
                {box.isOff ? null : box.isTable ? (
                  <p className="card-table-text">{say('table_text')}</p>
                ) : box.fields.length === 0 ? null : (
                  fields(box.fields)
                )}
              </section>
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
