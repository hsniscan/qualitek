import type { ReactElement } from 'react'
import type { FieldRule, FormField } from '../api/contract.ts'
import { fieldErrorKey, type Translate } from '../messages.ts'
import { idList } from './parts.tsx'

export interface SelectFieldProps {
  readonly t: Translate
  readonly formId: string
  readonly field: FormField
  readonly label: string
  readonly value: string
  readonly options: readonly { readonly value: string; readonly text: string }[]
  /** The first line, with the empty value: "choose one", or what choosing nothing means. */
  readonly empty: string
  readonly onValue: (value: string) => void
  readonly rule: FieldRule | undefined
  readonly invalid: boolean
  readonly inputRef: (field: FormField) => (element: HTMLElement | null) => void
  readonly autoFocus?: boolean
  /** Something said above the field that belongs to it. */
  readonly describedBy?: string | null
}

/** A list to choose one from, next to TextField. */
export function SelectField(props: SelectFieldProps): ReactElement {
  const { t, formId, field, label, value, options, empty, onValue, rule, invalid, inputRef } = props
  const id = `${formId}-${field}`
  const errorId = `${id}-error`
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-row">
        <select
          ref={inputRef(field)}
          id={id}
          data-field={field}
          autoFocus={props.autoFocus}
          value={value}
          onChange={(event) => {
            onValue(event.target.value)
          }}
          aria-invalid={invalid}
          aria-describedby={idList(props.describedBy, rule === undefined ? null : errorId)}
        >
          <option value="">{empty}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.text}
            </option>
          ))}
        </select>
      </div>
      {rule === undefined ? null : (
        <p id={errorId} className="field-error">
          {t(fieldErrorKey(field, rule))}
        </p>
      )}
    </div>
  )
}
