import type { TableView } from '../api/views-client.ts'

/**
 * What was added, by the paths of the table. A field of a group (`group.field`) is a column in each of its items
 * (`item.field`): the id of a field somebody has added is found nowhere else.
 */
export function columnsAdded(
  columns: TableView['columns'],
  added: readonly string[],
): readonly string[] {
  const isIt = (path: string, one: string): boolean =>
    path === one || (one.includes('.') && path.endsWith(one.slice(one.lastIndexOf('.'))))
  return columns.map(({ path }) => path).filter((path) => added.some((one) => isIt(path, one)))
}
