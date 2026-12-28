import type { ReactElement } from 'react'

export interface RadioCardProps {
  /** Of the group it is one of. */
  readonly name: string
  readonly value: string
  readonly text: string
  readonly hint: string | null
  readonly isOn: boolean
  readonly isBusy: boolean
  readonly isWrong: boolean
  readonly onChoose: () => void
}

/** One of a few things to choose between, as a card that is pressed as a whole. */
export function RadioCard(props: RadioCardProps): ReactElement {
  const { name, value, text, hint, isOn, isBusy, isWrong, onChoose } = props
  return (
    <label className={isOn ? 'design-type is-on' : 'design-type'}>
      <input
        type="radio"
        name={name}
        value={value}
        checked={isOn}
        aria-disabled={isBusy}
        aria-invalid={isWrong}
        onChange={onChoose}
      />
      <span>
        {text}
        {hint === null ? null : <small>{hint}</small>}
      </span>
    </label>
  )
}
