import type { GridRow } from './types.ts'

/**
 * Which row of the table it is: a record that was opened in a row under the table may stand in the list as well by
 * now, and then it is drawn twice (decision 0024, section 5).
 */
export const rowName = ({ id, isNew }: Pick<GridRow, 'id' | 'isNew'>): string =>
  isNew === undefined ? id : newName(id)
export const newName = (id: string): string => `new ${id}`
