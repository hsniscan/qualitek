import { useId, type ReactElement } from 'react'
import type { CardDesign, DesignField } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { isOpenBox, shownCard, type CardDraft, type ShownBox } from './card-draft.ts'
import { boxText, tabText } from './card-text.ts'
import { sayCardDesign, sayCount } from './messages-card-design.ts'

export interface ArrangePageProps {
  readonly locale: Locale
  readonly design: CardDesign
  readonly draft: CardDraft
  readonly chosen: readonly string[]
  /** It is asked where the chosen ones go: until then nothing else is done here. */
  readonly isAsking: boolean
  readonly onChoose: (name: string, isChosen: boolean) => void
}

/** The card as it is arranged here: its tabs, the boxes in them and their fields, and what is on nobody's card. */
export function ArrangePage(props: ArrangePageProps): ReactElement {
  const { locale, design, draft, chosen, isAsking, onChoose } = props
  const say = sayCardDesign(locale)
  const card = shownCard(design, draft)
  const id = useId()
  const part = (name: string | number): string => `${id}-${String(name)}`
  const fields = (all: readonly DesignField[]): ReactElement => (
    <ul className="card-fields">
      {all.map(({ name, label }) => (
        <li key={name}>
          <label className={chosen.includes(name) ? 'card-field is-on' : 'card-field'}>
            <input
              type="checkbox"
              checked={chosen.includes(name)}
              onChange={(event) => {
                onChoose(name, event.target.checked)
              }}
            />
            <span>{labelText(label, locale, '')}</span>
          </label>
        </li>
      ))}
    </ul>
  )
  const about = ({ key, isOff, isTable, isEmpty, fields: own }: ShownBox): string =>
    [
      ...(isTable ? [say('table')] : []),
      ...(isOff ? [say('off')] : []),
      ...(isEmpty ? [say('empty')] : []),
      ...(own.length === 0 && isOpenBox(key) ? [say('empty_now')] : []),
      ...(own.length > 0 && key === 'rest' ? [sayCount(locale, 'rest_about', own.length)] : []),
      ...(own.length > 0 && key === 'custom' ? [say('custom_about')] : []),
    ].join(', ')
  return (
    <div className="card-arrange" inert={isAsking}>
      {card.tabs.map((tab, at) => (
        <section key={tab.key} aria-labelledby={part(at)}>
          <div className="card-tab-head">
            <h3 id={part(at)}>{say('tab', { name: tabText(tab, locale) })}</h3>
            {tab.isEmpty ? <span className="card-about">{say('empty')}</span> : null}
          </div>
          {tab.boxes.map((box, n) => {
            const nameId = part(`${String(at)}-${String(n)}`)
            const said = about(box)
            return (
              <section
                key={box.key}
                data-box={box.key}
                tabIndex={-1}
                className={box.isOff || box.isEmpty ? 'card-box is-faint' : 'card-box'}
                aria-labelledby={nameId}
              >
                <div className="card-box-head">
                  <h4 id={nameId}>{boxText(box.key, box, locale)}</h4>
                  {said === '' ? null : <span className="card-about">{said}</span>}
                </div>
                {box.isTable ? (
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
