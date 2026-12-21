import type { ReactElement } from 'react'
import type { FieldRule, FormField } from '../api/contract.ts'
import { TextField } from '../auth/TextField.tsx'
import { fieldErrorKey, type Translate } from '../messages.ts'

const UTC = 'UTC'

/** The browser's own IANA zone; UTC when the browser does not say. */
export function browserTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return zone === '' ? UTC : zone
  } catch {
    return UTC
  }
}

/**
 * Zones to choose from: UTC first, then what the browser knows, with the browser's own zone
 * added if the list lacks it (an alias such as Europe/Kiev). Null when the browser cannot list
 * zones; the field is then a text input.
 */
export function timeZoneOptions(own: string): readonly string[] | null {
  // Older browsers lack supportedValuesOf, although the type says it is always there.
  const intl: { readonly supportedValuesOf?: (key: 'timeZone') => string[] } = Intl
  const list = intl.supportedValuesOf?.('timeZone') ?? null
  if (list === null) return null
  const zones = new Set<string>([UTC, ...list])
  zones.add(own)
  return [UTC, ...[...zones].filter((zone) => zone !== UTC).sort()]
}

export interface TimeZoneFieldProps {
  readonly t: Translate
  readonly formId: string
  readonly value: string
  readonly options: readonly string[] | null
  readonly onValue: (value: string) => void
  readonly rule: FieldRule | undefined
  readonly invalid: boolean
  readonly inputRef: (field: FormField) => (element: HTMLElement | null) => void
}

export function TimeZoneField(props: TimeZoneFieldProps): ReactElement {
  const { t, formId, value, options, onValue, rule, invalid, inputRef } = props
  if (options === null) {
    return (
      <TextField
        t={t}
        formId={formId}
        field="timezone"
        label={t('project_timezone_label')}
        hint={t('project_timezone_hint')}
        value={value}
        onValue={onValue}
        rule={rule}
        invalid={invalid}
        inputRef={inputRef}
        autoCapitalize="none"
        spellCheck={false}
      />
    )
  }
  const id = `${formId}-timezone`
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  return (
    <div className="field">
      <label htmlFor={id}>{t('project_timezone_label')}</label>
      <div className="input-row">
        <select
          ref={inputRef('timezone')}
          id={id}
          data-field="timezone"
          value={value}
          onChange={(event) => {
            onValue(event.target.value)
          }}
          aria-invalid={invalid}
          aria-describedby={rule === undefined ? hintId : `${hintId} ${errorId}`}
        >
          {options.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
      </div>
      <p id={hintId} className="field-hint">
        {t('project_timezone_hint')}
      </p>
      {rule === undefined ? null : (
        <p id={errorId} className="field-error">
          {t(fieldErrorKey('timezone', rule))}
        </p>
      )}
    </div>
  )
}
