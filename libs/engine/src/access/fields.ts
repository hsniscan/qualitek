/** Looking a path of a role's field list up in the compiled fields. */
import type { CompiledField, CompiledType } from './types.ts'

export function fieldAt(type: CompiledType | undefined, path: string): CompiledField | undefined {
  const [head = '', part] = path.split('.')
  const field = type?.fields.get(head)
  return part === undefined ? field : field?.inner.get(part)
}
