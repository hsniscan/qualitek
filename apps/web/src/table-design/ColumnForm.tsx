import { useId, type ReactElement } from 'react'
import type { TableDesign } from '../api/views-client.ts'
import type { Locale } from '../messages.ts'
import { idList } from '../people/parts.tsx'
import {
  COLUMN_TYPES,
  COLUMN_UNITS,
  MAX_DECIMALS,
  type ColumnDraft,
  type Wrong,
} from './column-draft.ts'
import { besideText, decimalsText } from './design-text.ts'
import { sayDesign } from './messages-design.ts'

const TYPE_NAMES = {
  text: 'type_text',
  number: 'type_number',
  date: 'type_date',
  boolean: 'type_boolean',
} as const
const TYPE_HINTS = { text: 'type_text_hint', number: 'type_number_hint' } as const

export interface ColumnFormProps {
  readonly locale: Locale
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly draft: ColumnDraft
  readonly places: TableDesign['places']
  /** What is wrong with one of the boxes. */
  readonly wrong: { readonly at: Wrong['at']; readonly text: string } | null
  /** The answer to what was typed is on its way. */
  readonly isBusy: boolean
  readonly onWrite: (part: Partial<ColumnDraft>) => void
  readonly onNext: () => void
}

/** What the new column is called, what is written in it and where it stands. */
export function ColumnForm(props: ColumnFormProps): ReactElement {
  const { locale, id, draft, places, wrong, isBusy, onWrite, onNext } = props
  const say = sayDesign(locale)
  const own = useId()
  const part = (name: string): string => `${own}-${name}`
  const isWrong = (at: Wrong['at']): boolean => wrong?.at === at
  const wrongAt = (at: Wrong['at']): ReactElement | null =>
    wrong?.at === at ? (
      <p id={part(`${at}-wrong`)} role="alert" className="field-error">
        {wrong.text}
      </p>
    ) : null
  return (
    <form
      id={id}
      className="design-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onNext()
      }}
    >
      <div className="field">
        <label htmlFor={part('label')}>{say('name')}</label>
        <div className="input-row">
          <input
            id={part('label')}
            type="text"
            autoComplete="off"
            spellCheck={false}
            readOnly={isBusy}
            aria-required
            aria-invalid={isWrong('label')}
            aria-describedby={idList(
              part('label-hint'),
              isWrong('label') ? part('label-wrong') : null,
            )}
            value={draft.label}
            onChange={(event) => {
              onWrite({ label: event.target.value })
            }}
          />
        </div>
        {wrongAt('label')}
        <p id={part('label-hint')} className="field-hint">
          {say('name_hint')}
        </p>
      </div>

      <fieldset
        className="choice field"
        aria-describedby={idList(part('type-hint'), isWrong('type') ? part('type-wrong') : null)}
      >
        <legend>{say('type')}</legend>
        <div className="design-types">
          {COLUMN_TYPES.map((type) => (
            <label key={type} className={draft.type === type ? 'design-type is-on' : 'design-type'}>
              <input
                type="radio"
                name={part('type')}
                value={type}
                checked={draft.type === type}
                aria-disabled={isBusy}
                aria-invalid={isWrong('type')}
                onChange={() => {
                  onWrite({ type })
                }}
              />
              <span>
                {say(TYPE_NAMES[type])}
                {type === 'text' || type === 'number' ? (
                  <small>{say(TYPE_HINTS[type])}</small>
                ) : null}
              </span>
            </label>
          ))}
        </div>
        {wrongAt('type')}
        <p id={part('type-hint')} className="field-hint">
          {say('type_hint')}
        </p>
      </fieldset>

      {draft.type === 'number' ? (
        <div className="design-two">
          <div className="field">
            <label htmlFor={part('unit')}>{say('unit')}</label>
            <div className="input-row">
              <select
                id={part('unit')}
                value={draft.unit}
                onChange={(event) => {
                  onWrite({ unit: event.target.value })
                }}
              >
                <option value="">{say('unit_none')}</option>
                {COLUMN_UNITS.map((unit) => (
                  <option key={unit}>{unit}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor={part('decimals')}>{say('decimals')}</label>
            <div className="input-row">
              <select
                id={part('decimals')}
                value={String(draft.decimals)}
                onChange={(event) => {
                  onWrite({ decimals: Number(event.target.value) })
                }}
              >
                {Array.from({ length: MAX_DECIMALS + 1 }, (_, decimals) => (
                  <option key={decimals} value={String(decimals)}>
                    {decimalsText(decimals, locale)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      ) : null}
      {draft.type === 'date' ? (
        <div className="design-check">
          <label className="choice-option">
            <input
              type="checkbox"
              checked={draft.happened}
              aria-describedby={part('happened-hint')}
              onChange={() => {
                onWrite({ happened: !draft.happened })
              }}
            />
            <span>{say('happened')}</span>
          </label>
          <p id={part('happened-hint')} className="field-hint">
            {say('happened_hint')}
          </p>
        </div>
      ) : null}

      <div className="field">
        <label htmlFor={part('place')}>{say('place')}</label>
        <div className="input-row">
          <select
            id={part('place')}
            value={draft.after}
            onChange={(event) => {
              onWrite({ after: event.target.value })
            }}
          >
            {places.map((place) => (
              <option key={place.after} value={place.after}>
                {besideText(place, locale)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </form>
  )
}
