import { useId, type ReactElement } from 'react'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import type { Label } from '../types.ts'

export interface SavedOption {
  readonly id: string
  readonly label: Label
}

export interface SavedChoicesProps {
  readonly context: CellContext
  readonly saved: readonly SavedOption[]
  readonly chosen: string | null
  readonly onChoose: (id: string | null) => void
}

/** The ready filters of the definition: one at a time, or none. */
export function SavedChoices({
  context: { t, locale },
  saved,
  chosen,
  onChoose,
}: SavedChoicesProps): ReactElement {
  const name = useId()
  const all = [
    { id: null, text: t('filter_saved_none') },
    ...saved.map(({ id, label }) => ({ id, text: labelText(label, locale, id) })),
  ]
  return (
    <div role="radiogroup" aria-label={t('filter_saved')} className="filter-options">
      {all.map(({ id, text }) => (
        <label key={id ?? ''} className="choice-option filter-option">
          <input
            type="radio"
            name={name}
            checked={id === chosen}
            onChange={() => {
              onChoose(id)
            }}
          />
          <span>{text}</span>
        </label>
      ))}
    </div>
  )
}
