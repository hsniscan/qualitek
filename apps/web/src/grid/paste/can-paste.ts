import type { TableColumn, TableView } from '../../api/views-client.ts'

// Whether a table takes what is copied from a worksheet (decision 0027, sections 1 and 4). Read with the page: the
// window itself, and all that reads a cell, comes when it is opened.

/** Links with fields of their own are not made in a cell, and what is worked out is written by nobody. */
export const takesPasted = ({ write, later }: TableColumn): boolean =>
  write !== undefined && write.through !== true && later === undefined

/** This person writes something in it, and its records have a number they are found by. */
export const canPaste = ({ edit, columns }: Pick<TableView, 'edit' | 'columns'>): boolean =>
  edit === 'inline' && columns.some(({ key }) => key === true) && columns.some(takesPasted)
