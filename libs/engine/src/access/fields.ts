/** Looking a path of a role's field list up in the compiled fields. */
import type { CompiledField, CompiledType } from './types.ts'

type Fields = Pick<CompiledType, 'fields'>

export function fieldAt(type: Fields | undefined, path: string): CompiledField | undefined {
  const [head = '', part] = path.split('.')
  const field = type?.fields.get(head)
  return part === undefined ? field : field?.inner.get(part)
}

/**
 * Whether a value there may wait for a yes (decision 0034 §7): one plain value of the record or of a group. A link, a
 * person and a company are ids: whoever is asked may not know what they name.
 */
export function canWait(type: Fields | undefined, path: string): boolean {
  const field = fieldAt(type, path)
  const [head = ''] = path.split('.')
  const within = head === path ? undefined : fieldAt(type, head)?.kind
  return (
    field?.kind === 'value' &&
    field.holds === undefined &&
    (within === undefined || within === 'group')
  )
}
