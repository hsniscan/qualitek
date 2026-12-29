import type { ReactElement } from 'react'
import type { Locale } from '../messages.ts'
import { sayCardDesign } from './messages-card-design.ts'

export interface BoxSwitchProps {
  readonly locale: Locale
  /** What the box is called. */
  readonly name: string
  readonly isOff: boolean
  readonly onOff: (isOff: boolean) => void
}

/** Whether a box is on the card of anybody. */
export function BoxSwitch({ locale, name, isOff, onOff }: BoxSwitchProps): ReactElement {
  const say = sayCardDesign(locale)
  return (
    <button
      type="button"
      role="switch"
      className="card-switch"
      aria-checked={!isOff}
      aria-label={say('box_switch', { name })}
      onClick={() => {
        onOff(!isOff)
      }}
    >
      <i aria-hidden="true" />
      <span aria-hidden="true">{say(isOff ? 'box_off' : 'box_on')}</span>
    </button>
  )
}
