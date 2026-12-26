import { useEffect } from 'react'
import { lead } from '../lead.ts'

/** What was pressed goes from the page with what it said: on to the cell somebody stands on, or the table. */
export function backToTable(): void {
  const table = document.querySelector<HTMLElement>('.grid-panel [role="grid"]')
  const cell = table?.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')
  lead(cell ?? table)
}

/** Of a window: whatever has closed it, the person is in the table again, on the cell they stood on. */
export function useWayBack(): void {
  useEffect(
    () => () => {
      const { activeElement: focused } = document
      if (focused === null || focused === document.body) backToTable()
    },
    [],
  )
}
