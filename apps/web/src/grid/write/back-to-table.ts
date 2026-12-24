import { lead } from '../lead.ts'

/** What was pressed goes from the page with what it said: on to the cell somebody stands on, or the table. */
export function backToTable(): void {
  const table = document.querySelector<HTMLElement>('.grid-panel [role="grid"]')
  const cell = table?.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')
  lead(cell ?? table)
}
