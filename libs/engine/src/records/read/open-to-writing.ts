/**
 * What of a person's rights the server would take today (decision 0019 §1, `can`): the rights speak of roles, and a field
 * nobody writes is no less closed because a role may write it.
 */
import type { RowCan } from '../../access/row-rights.ts'
import type { PartFields, RecordField, RecordModel } from '../model/types.ts'

/** A file cannot be sent yet (5-7), and the engine writes the others. */
const isShut = ({ type }: Pick<RecordField, 'type'>): boolean =>
  type === 'closed' || type === 'file'

const shutIn = (parts: PartFields): readonly string[] =>
  [...parts.values()].filter(isShut).map(({ path }) => path)

function shutPaths({ fields }: RecordModel): ReadonlySet<string> {
  const paths = [...fields.values()].flatMap((field): readonly string[] => {
    if (field.type === 'link') return shutIn(field.through)
    if (field.type === 'table') return shutIn(field.columns)
    if (field.type === 'group') return [...field.items.values()].flatMap((i) => shutIn(i.fields))
    return isShut(field) ? [field.path] : []
  })
  return new Set(paths)
}

const NOTHING: RowCan = Object.freeze({ delete: false, assign: false, writable: [] })

/** Rows with the same rights share one list. */
export function openToWriting(model: RecordModel | undefined): (can: RowCan) => RowCan {
  if (model?.ready !== true) return () => NOTHING
  const shut = shutPaths(model)
  const lists = new Map<string, readonly string[]>()
  return (can) => {
    const writable = can.writable.filter((path) => !shut.has(path))
    const name = writable.join(' ')
    const shared = lists.get(name) ?? writable
    lists.set(name, shared)
    return { ...can, writable: shared }
  }
}
