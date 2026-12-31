import { useId, type ReactElement } from 'react'
import type { TableDesign } from '../api/views-client.ts'
import { idList } from '../people/parts.tsx'
import { ChoicePart, type FormWrong } from './ChoicePart.tsx'
import {
  COLUMN_TYPES,
  COLUMN_UNITS,
  MAX_DECIMALS,
  type ColumnDraft,
  type Wrong,
} from './column-draft.ts'
import { besideText, decimalsText, type ReadyList, type Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'
import { Bold } from './OptionsPart.tsx'
import { RadioCard } from './RadioCard.tsx'

const TYPE_NAMES = {
  text: 'type_text',
  number: 'type_number',
  date: 'type_date',
  boolean: 'type_boolean',
  choice: 'type_choice',
  user: 'type_user',
  party: 'type_party',
} as const
const TYPE_HINTS = {
  text: 'type_text_hint',
  number: 'type_number_hint',
  date: null,
  boolean: null,
  choice: 'type_choice_hint',
  user: 'type_user_hint',
  party: 'type_party_hint',
} as const

export interface ColumnFormProps extends Words {
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly draft: ColumnDraft
  /** Null: it goes at the end of each item of a group. */
  readonly places: TableDesign['places'] | null
  /** Of a group: what is added, and to what. */
  readonly about: string | null
  /** What is wrong with one of the boxes. */
  readonly wrong: FormWrong | null
  /** The ready lists a new column can take its options from. */
  readonly lists: readonly ReadyList[]
  /** The answer to what was typed is on its way. */
  readonly isBusy: boolean
  /** For a moment no press is taken that leads away. */
  readonly isQuiet: boolean
  readonly onWrite: (part: Partial<ColumnDraft>) => void
  /** To the page of these lists. */
  readonly onLists: () => void
  readonly onNext: () => void
}

/** What the new column is called, what is written in it and where it stands. */
export function ColumnForm(props: ColumnFormProps): ReactElement {
  const { t, locale, id, draft, places, lists, wrong, isBusy, onLists, onNext } = props
  const { isQuiet, onWrite } = props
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
      {props.about === null ? null : (
        <div className="design-fact">
          <p>
            <Bold text={props.about} />
          </p>
        </div>
      )}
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
          {COLUMN_TYPES.map((type) => {
            const hint = TYPE_HINTS[type]
            return (
              <RadioCard
                key={type}
                {...{ name: part('type'), value: type, isBusy, isWrong: isWrong('type') }}
                text={say(TYPE_NAMES[type])}
                hint={hint === null ? null : say(hint)}
                isOn={draft.type === type}
                onChoose={() => {
                  onWrite({ type })
                }}
              />
            )
          })}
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
      {draft.type === 'choice' ? (
        <ChoicePart {...{ t, locale, draft, lists, wrong, isBusy, isQuiet, onWrite, onLists }} />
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

      {places === null ? (
        <p className="field-hint">{say('group_place')}</p>
      ) : (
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
      )}
    </form>
  )
}
