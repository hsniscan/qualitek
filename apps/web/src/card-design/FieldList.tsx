import type { ReactElement } from 'react'
import type { DesignField } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'

export interface FieldListProps {
  readonly locale: Locale
  readonly fields: readonly DesignField[]
  readonly chosen: readonly string[]
  readonly onChoose: (name: string, isChosen: boolean) => void
}

/** Fields of a card, to be chosen. */
export function FieldList({ locale, fields, chosen, onChoose }: FieldListProps): ReactElement {
  return (
    <ul className="card-fields">
      {fields.map(({ name, label }) => (
        <li key={name}>
          <label className={chosen.includes(name) ? 'card-field is-on' : 'card-field'}>
            <input
              type="checkbox"
              checked={chosen.includes(name)}
              onChange={(event) => {
                onChoose(name, event.target.checked)
              }}
            />
            <span>{labelText(label, locale, '')}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}
