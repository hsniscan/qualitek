import type { ReactElement } from 'react'
import type { CardField } from '../api/card-schemas.ts'
import { columnOf } from './card-value.ts'
import type { CardKit } from './kit.ts'

/** Under a value of the card: what waits there for a yes (decision 0034 §7), also where this person does not write. */
export function CardWaits({
  kit: { hand, context },
  field,
}: {
  readonly kit: CardKit
  readonly field: CardField
}): ReactElement | null {
  const { path } = field
  // The box that is open says it itself, in its sheet.
  if (hand === null || hand.open?.path === path) return null
  const { cells, row } = hand
  const column = cells.columns.find((one) => one.path === path) ?? columnOf(field, null)
  return (
    <cells.WaitsNote
      {...{ context, column, record: row, writes: cells }}
      onBack={() => {
        hand.onFocus(path)
      }}
    />
  )
}
