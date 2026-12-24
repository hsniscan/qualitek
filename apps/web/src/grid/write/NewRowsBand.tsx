import type { ReactElement } from 'react'
import type { CellContext } from '../cell-value.ts'
import { cellsText } from './messages-cells.ts'

/** Between the list and the rows that are typed under it (decision 0024, section 5): when they are saved. */
export function NewRowsBand({ context }: { readonly context: CellContext }): ReactElement {
  const { locale } = context
  return (
    <p>
      <b>{cellsText(locale, 'new_rows')}</b> <span>{cellsText(locale, 'new_rows_how')}</span>
    </p>
  )
}
