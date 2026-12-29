import { useId, type ReactElement, type ReactNode } from 'react'
import type { CardDesign } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { besideIn, groupsFor, type Editing, type EditingPart } from './box-draft.ts'
import { BoxSwitch } from './BoxSwitch.tsx'
import { GENERAL, shownCard, type CardDraft } from './card-draft.ts'
import { boxText, placeText, tabText } from './card-text.ts'
import { FieldList } from './FieldList.tsx'
import { sayCardDesign, sayCount } from './messages-card-design.ts'

export interface BoxPageProps {
  readonly locale: Locale
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly design: CardDesign
  readonly draft: CardDraft
  readonly editing: Editing
  /** What is wrong with the name. */
  readonly wrong: string | null
  /** For a moment nothing is chosen: the page has come to lie where something else was pressed. */
  readonly isQuiet: boolean
  readonly onChange: (part: EditingPart) => void
  readonly onKeep: () => void
}

/** The value of "En üstte": no box is called so. */
const FIRST = ''

/** Everything about one box, new or not: what it is called, where it is, whether it is closed, and what is in it. */
export function BoxPage(props: BoxPageProps): ReactElement {
  const { locale, id, design, draft, editing, wrong, isQuiet, onChange, onKeep } = props
  const { key, name, tab, after, isOff, fields } = editing
  const say = sayCardDesign(locale)
  const own = useId()
  const part = (one: string | number): string => `${own}-${String(one)}`
  const { tabs } = shownCard(design, draft)
  const shown = new Map(tabs.flatMap(({ boxes }) => boxes.map((box) => [box.key, box])))
  const textOf = (box: string): string => boxText(box, shown.get(box) ?? { label: null }, locale)
  const isTable = key !== null && shown.get(key)?.isTable === true
  const row = (
    at: string,
    label: string,
    control: (own: string) => ReactElement,
    said: ReactNode = null,
  ): ReactElement => (
    <div className="field">
      <label htmlFor={part(at)}>{label}</label>
      <div className="input-row">{control(part(at))}</div>
      {said}
    </div>
  )
  return (
    <form
      id={id}
      className="card-page"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onKeep()
      }}
    >
      <div className="card-box card-page-box">
        {row(
          'box',
          say('box_name'),
          (own) => (
            <input
              id={own}
              data-name="box"
              type="text"
              autoComplete="off"
              spellCheck={false}
              aria-required
              aria-invalid={wrong !== null}
              aria-describedby={wrong === null ? undefined : part('wrong')}
              value={name}
              onChange={(event) => {
                onChange({ name: event.target.value })
              }}
            />
          ),
          wrong === null ? null : (
            <p id={part('wrong')} role="alert" className="field-error">
              {wrong}
            </p>
          ),
        )}
        <div className="card-where-fields">
          {row('tab', say('in_tab'), (own) => (
            <select
              id={own}
              value={tab}
              onChange={(event) => {
                onChange({ tab: event.target.value })
              }}
            >
              {tabs.map((one) => (
                <option key={one.key} value={one.key}>
                  {tabText(one, locale)}
                </option>
              ))}
            </select>
          ))}
          {row('place', say('place'), (own) => (
            <select
              id={own}
              value={after ?? FIRST}
              onChange={(event) => {
                onChange({ after: event.target.value === FIRST ? null : event.target.value })
              }}
            >
              <option value={FIRST}>{placeText(null, locale)}</option>
              {besideIn(draft, tab, key).map((box) => (
                <option key={box.key} value={box.key}>
                  {placeText(textOf(box.key), locale)}
                </option>
              ))}
            </select>
          ))}
        </div>
        <div className="card-page-off" inert={isQuiet}>
          <BoxSwitch
            {...{ locale, isOff }}
            name={name}
            onOff={(next) => {
              onChange({ isOff: next })
            }}
          />
          <p className="card-about">{say(isOff ? 'off_now' : 'off_hint')}</p>
        </div>
      </div>
      {isTable ? (
        <p className="card-table-text">{say('table_page')}</p>
      ) : (
        <section className="card-pick" inert={isQuiet} aria-labelledby={part('pick')}>
          <div className="card-tab-head">
            <h3 id={part('pick')}>{say('pick')}</h3>
            <span className="card-about">{sayCount(locale, 'picked', fields.length)}</span>
          </div>
          {groupsFor(design, draft, key).map((group, n) => {
            const { box } = group
            const place = tabs.find((one) => one.key === group.tab)
            const about = [
              ...(box !== null && box.key === key ? [say('here_now')] : []),
              ...(place === undefined || place.key === GENERAL
                ? []
                : [say('tab', { name: tabText(place, locale) })]),
              ...(box?.isOff === true ? [say('off')] : []),
            ].join(', ')
            return (
              <section key={box?.key ?? 'hidden'} className="card-box" aria-labelledby={part(n)}>
                <div className="card-box-name">
                  <h4 id={part(n)}>{box === null ? say('hidden') : textOf(box.key)}</h4>
                  {about === '' ? null : <span className="card-about">{about}</span>}
                </div>
                <FieldList
                  {...{ locale, fields: group.fields, chosen: fields }}
                  onChoose={(one, isIn) => {
                    onChange({
                      fields: isIn ? [...fields, one] : fields.filter((other) => other !== one),
                    })
                  }}
                />
              </section>
            )
          })}
        </section>
      )}
    </form>
  )
}
