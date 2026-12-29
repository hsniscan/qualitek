import { useId, type ReactElement } from 'react'
import type { WrongNaming } from './card-draft.ts'

export interface NameFieldProps {
  /** Which one of the page: the panel finds it by this where something is wrong with it. */
  readonly at: WrongNaming['at']
  readonly label: string
  readonly value: string
  /** What is wrong with it. */
  readonly wrong: string | null
  readonly onWrite: (name: string) => void
}

/** What a box or a tab is called, to be written. */
export function NameField({ at, label, value, wrong, onWrite }: NameFieldProps): ReactElement {
  const [id, wrongId] = [useId(), useId()]
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-row">
        <input
          id={id}
          data-name={at}
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-required
          aria-invalid={wrong !== null}
          aria-describedby={wrong === null ? undefined : wrongId}
          value={value}
          onChange={(event) => {
            onWrite(event.target.value)
          }}
        />
      </div>
      {wrong === null ? null : (
        <p id={wrongId} role="alert" className="field-error">
          {wrong}
        </p>
      )}
    </div>
  )
}
