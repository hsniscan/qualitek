import { useId, type ReactElement } from 'react'
import type { CardDesign } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { besideIn, type Editing, type EditingPart } from './box-draft.ts'
import { BoxSwitch } from './BoxSwitch.tsx'
import { shownCard, type CardDraft } from './card-draft.ts'
import { boxText, placeText, tabText } from './card-text.ts'
import { FieldPick } from './FieldPick.tsx'
import { sayCardDesign } from './messages-card-design.ts'
import { NameField } from './NameField.tsx'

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
  const row = (at: string, label: string, control: (own: string) => ReactElement): ReactElement => (
    <div className="field">
      <label htmlFor={part(at)}>{label}</label>
      <div className="input-row">{control(part(at))}</div>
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
        <NameField
          {...{ at: 'box', label: say('box_name'), value: name, wrong }}
          onWrite={(next) => {
            onChange({ name: next })
          }}
        />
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
        <FieldPick
          {...{ locale, design, draft, isQuiet, box: key, chosen: fields }}
          onChange={(next) => {
            onChange({ fields: next })
          }}
        />
      )}
    </form>
  )
}
