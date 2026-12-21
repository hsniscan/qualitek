import type { ReactElement } from 'react'
import type { FieldRule, FormField } from '../api/contract.ts'
import {
  fieldErrorKey,
  LOCALES,
  type Locale,
  type MessageKey,
  type Translate,
} from '../messages.ts'

const LOCALE_NAME: Readonly<Record<Locale, MessageKey>> = {
  tr: 'locale_name_tr',
  en: 'locale_name_en',
}

export interface LocaleFieldProps {
  readonly t: Translate
  readonly formId: string
  readonly value: Locale
  readonly onValue: (value: Locale) => void
  readonly rule: FieldRule | undefined
  readonly invalid: boolean
  readonly inputRef: (field: FormField) => (element: HTMLElement | null) => void
}

/** The account language as two radio buttons; the first carries the focus hook. */
export function LocaleField(props: LocaleFieldProps): ReactElement {
  const { t, formId, value, onValue, rule, invalid, inputRef } = props
  const name = `${formId}-locale`
  const errorId = `${name}-error`
  return (
    <fieldset className="field choice">
      <legend>{t('locale_label')}</legend>
      <div className="choice-options">
        {LOCALES.map((option, index) => (
          <label key={option} className="choice-option" lang={option}>
            <input
              ref={index === 0 ? inputRef('locale') : undefined}
              type="radio"
              name={name}
              value={option}
              data-field={index === 0 ? 'locale' : undefined}
              checked={value === option}
              onChange={() => {
                onValue(option)
              }}
              aria-invalid={invalid}
              aria-describedby={rule === undefined ? undefined : errorId}
            />
            {t(LOCALE_NAME[option])}
          </label>
        ))}
      </div>
      {rule === undefined ? null : (
        <p id={errorId} className="field-error">
          {t(fieldErrorKey('locale', rule))}
        </p>
      )}
    </fieldset>
  )
}
