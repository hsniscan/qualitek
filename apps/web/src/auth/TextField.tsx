import { useState, type InputHTMLAttributes, type ReactElement, type ReactNode } from 'react'
import type { FieldRule, FormField } from '../api/contract.ts'
import { fieldErrorKey, type Translate } from '../messages.ts'

type NativeInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'id' | 'value' | 'onChange' | 'aria-invalid' | 'aria-describedby' | 'ref'
>

export interface TextFieldProps extends NativeInputProps {
  readonly t: Translate
  readonly formId: string
  readonly field: FormField
  readonly label: string
  readonly value: string
  readonly onValue: (value: string) => void
  readonly rule: FieldRule | undefined
  readonly invalid: boolean
  readonly hint?: string
  /** A server message for this field that is not a field rule (code_taken); wins over the rule. */
  readonly message?: string | undefined
  readonly inputRef: (field: FormField) => (element: HTMLElement | null) => void
  /** Control placed inside the input's right edge (the password toggle). */
  readonly trailing?: ReactNode
}

export function TextField(props: TextFieldProps): ReactElement {
  const {
    t,
    formId,
    field,
    label,
    value,
    onValue,
    rule,
    invalid,
    hint,
    message,
    inputRef,
    trailing,
    ...native
  } = props
  const id = `${formId}-${field}`
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const errorText = message ?? (rule === undefined ? undefined : t(fieldErrorKey(field, rule)))
  const describedBy = [hint === undefined ? null : hintId, errorText === undefined ? null : errorId]
    .filter((part) => part !== null)
    .join(' ')
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={trailing === undefined ? 'input-row' : 'input-row has-trailing'}>
        <input
          {...native}
          ref={inputRef(field)}
          id={id}
          data-field={field}
          value={value}
          onChange={(event) => {
            onValue(event.target.value)
          }}
          aria-invalid={invalid}
          aria-describedby={describedBy === '' ? undefined : describedBy}
        />
        {trailing}
      </div>
      {hint === undefined ? null : (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
      {errorText === undefined ? null : (
        <p id={errorId} className="field-error">
          {errorText}
        </p>
      )}
    </div>
  )
}

export type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'field' | 'label'>

/**
 * Password input with a show/hide toggle. The visible text says what the button will do
 * ("Göster" / "Gizle") and the accessible name follows it, so aria-pressed is not used:
 * ARIA APG (button pattern) says a toggle whose label changes must not also carry aria-pressed,
 * and WCAG 2.5.3 wants the visible text inside the name.
 */
export function PasswordField(props: PasswordFieldProps): ReactElement {
  const [visible, setVisible] = useState(false)
  const { t } = props
  const inputId = `${props.formId}-password`
  return (
    <TextField
      {...props}
      field="password"
      label={t('password_label')}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      trailing={
        <button
          type="button"
          className="password-toggle"
          aria-label={t(visible ? 'password_hide_label' : 'password_show_label')}
          aria-controls={inputId}
          data-state={visible ? 'shown' : 'hidden'}
          onClick={() => {
            setVisible((shown) => !shown)
          }}
        >
          {t(visible ? 'password_hide' : 'password_show')}
        </button>
      }
    />
  )
}
