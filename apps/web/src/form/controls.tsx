import type { KeyboardEvent, ReactElement, ReactNode } from 'react'
import type { Locale } from '../messages.ts'
import { idList } from '../people/parts.tsx'
import { Disclosure } from '../ui/Disclosure.tsx'
import { CheckIcon, ChevronDownIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import { keyOf } from './draft.ts'
import { partId } from './ids.ts'
import { formText } from './messages-form.ts'
import type { Entry, FormField, FormOption } from './types.ts'

// The boxes of the window. Each is given what stands in it and says what it should be; none knows more
// than its own field.

export interface ControlProps {
  readonly locale: Locale
  readonly field: FormField
  /** Of the element with its name. */
  readonly labelledBy: string
  /** Of what helps and of what is wrong. */
  readonly describedBy: string | undefined
  readonly invalid: boolean
  readonly entry: Entry | undefined
  readonly readOnly: boolean
  readonly onEntry: (entry: Entry) => void
  readonly onLeave: () => void
}

const typed = (entry: Entry | undefined): string => (typeof entry === 'string' ? entry : '')
const chosen = (entry: Entry | undefined): readonly string[] =>
  typeof entry === 'object' ? entry : []

const INCH = 'in'
export const unitText = (unit: string, locale: Locale): string =>
  unit === INCH ? formText(locale, 'unit_inch') : unit

/** `end`: which end of a range it is, where there is no room for a word before the box. */
export function NumberBox({
  id,
  end,
  ...props
}: ControlProps & {
  readonly id: string
  readonly end?: string
}): ReactElement {
  const { locale, field, labelledBy, describedBy, invalid, entry, readOnly } = props
  const { unit } = field.rule
  const unitId = partId(id, 'unit')
  return (
    <div className="input-row form-number">
      <input
        id={id}
        type="text"
        // Inches are typed as fractions too, and that keyboard has no "/".
        inputMode={unit === INCH ? 'text' : 'decimal'}
        autoComplete="off"
        aria-labelledby={labelledBy}
        aria-describedby={idList(unit === undefined ? null : unitId, describedBy)}
        aria-invalid={invalid}
        aria-required={field.rule.required}
        readOnly={readOnly}
        placeholder={field.emptyLabel && labelText(field.emptyLabel, locale, '')}
        value={typed(entry)}
        onChange={(event) => {
          props.onEntry(event.target.value)
        }}
        onBlur={props.onLeave}
      />
      {unit === undefined ? null : (
        // a press on it goes to the box, which does not lose the keyboard for it
        <label
          htmlFor={id}
          className="form-unit"
          onMouseDown={(event) => {
            event.preventDefault()
          }}
        >
          <span id={unitId}>{unitText(unit, locale)}</span>
          {end === undefined ? null : (
            <span className="form-narrow" aria-hidden="true">
              , {end}
            </span>
          )}
        </label>
      )}
    </div>
  )
}

export function TextBox(props: ControlProps): ReactElement {
  const { locale, field, entry } = props
  const common = {
    'aria-labelledby': props.labelledBy,
    'aria-describedby': props.describedBy,
    'aria-invalid': props.invalid,
    'aria-required': field.rule.required,
    readOnly: props.readOnly,
    // never none: the height of the box asks whether it is shown (components.css)
    placeholder: field.emptyLabel === undefined ? ' ' : labelText(field.emptyLabel, locale, ' '),
    value: typed(entry),
    onBlur: props.onLeave,
  }
  return (
    <div className="input-row">
      {field.rule.type === 'long_text' ? (
        <textarea
          {...common}
          rows={1}
          onChange={(event) => {
            props.onEntry(event.target.value)
          }}
        />
      ) : (
        <input
          {...common}
          type="text"
          autoComplete="off"
          onChange={(event) => {
            props.onEntry(event.target.value)
          }}
        />
      )}
    </div>
  )
}

const optionsOf = ({ rule }: FormField, now: readonly string[]): readonly FormOption[] =>
  (rule.options ?? []).filter(({ id, active }) => active || now.includes(id))

const nameOf = ({ short, label, id }: FormOption, locale: Locale): string =>
  labelText(short ?? label, locale, id)

/** In the order of the list, whichever was pressed first. */
const toggled = (field: FormField, now: readonly string[], id: string): readonly string[] =>
  (field.rule.options ?? [])
    .map((option) => option.id)
    .filter((one) => (one === id ? !now.includes(id) : now.includes(one)))

/** Enter in a box to tick would save the record. One held down is nobody's press (RecordFormDialog.tsx). */
function tickOnEnter(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key !== 'Enter') return
  event.preventDefault()
  if (!event.repeat) event.currentTarget.click()
}

function Tick({
  option,
  props,
  children,
  className,
}: {
  readonly option: FormOption
  readonly props: ControlProps
  readonly children: (isOn: boolean) => ReactNode
  readonly className: string
}): ReactElement {
  const now = chosen(props.entry)
  const isOn = now.includes(option.id)
  const whole = labelText(option.label, props.locale, option.id)
  return (
    <label className={className} title={whole}>
      <input
        type="checkbox"
        checked={isOn}
        aria-invalid={props.invalid}
        aria-disabled={props.readOnly}
        // read out after the short name, which is all that stands there
        title={whole === nameOf(option, props.locale) ? undefined : whole}
        onKeyDown={tickOnEnter}
        onChange={() => {
          props.onEntry(toggled(props.field, now, option.id))
        }}
      />
      {children(isOn)}
    </label>
  )
}

/** A few options side by side, each to be switched on. */
export function Chips(props: ControlProps): ReactElement {
  const { locale, field, entry } = props
  return (
    <div
      role="group"
      className="form-chips"
      aria-labelledby={props.labelledBy}
      aria-describedby={props.describedBy}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) props.onLeave()
      }}
    >
      {optionsOf(field, chosen(entry)).map((option) => (
        <Tick key={option.id} option={option} props={props} className="form-chip">
          {(isOn) => (
            <>
              {isOn ? <CheckIcon /> : null}
              <span>{nameOf(option, locale)}</span>
            </>
          )}
        </Tick>
      ))}
    </div>
  )
}

/** Options of a list that may be long: one of them, or several behind a button that says which. */
export function OptionList(props: ControlProps): ReactElement {
  const { locale, field, entry, labelledBy, describedBy } = props
  const now = chosen(entry)
  const options = optionsOf(field, now)
  const empty =
    field.emptyLabel === undefined
      ? formText(locale, 'none_chosen')
      : labelText(field.emptyLabel, locale, '')
  if (field.rule.many !== true) {
    return (
      <div className="input-row">
        <select
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          aria-invalid={props.invalid}
          aria-required={field.rule.required}
          aria-disabled={props.readOnly}
          value={now[0] ?? ''}
          onChange={(event) => {
            props.onEntry(event.target.value === '' ? [] : [event.target.value])
          }}
          onBlur={props.onLeave}
        >
          <option value="">{empty}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {labelText(option.label, locale, option.id)}
            </option>
          ))}
        </select>
      </div>
    )
  }
  const names = options.filter(({ id }) => now.includes(id)).map((one) => nameOf(one, locale))
  const look = [
    'form-list-button',
    ...(names.length === 0 ? ['form-list-empty'] : []),
    ...(props.invalid ? ['form-list-wrong'] : []),
  ]
  const shown = names.length === 0 ? empty : names.join(', ')
  return (
    <div role="group" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      <Disclosure
        className="form-list"
        buttonClass={look.join(' ')}
        label={`${labelText(field.label, locale, keyOf(field))}: ${shown}`}
        button={
          <>
            <span className="form-list-shown">{shown}</span>
            <ChevronDownIcon />
          </>
        }
      >
        <div className="popover-list">
          {options.map((option) => (
            <Tick key={option.id} option={option} props={props} className="choice-option">
              {() => <span>{labelText(option.label, locale, option.id)}</span>}
            </Tick>
          ))}
        </div>
      </Disclosure>
    </div>
  )
}
