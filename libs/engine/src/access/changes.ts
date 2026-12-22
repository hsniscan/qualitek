/** What a request writes, as the write checks read it. */
import { fieldAt } from './fields.ts'
import type { CompiledType } from './types.ts'

/**
 * Path as in a role's field list -> new value. Of the values only two things are looked at: the party in a party field,
 * and which extra fields a link brings with it (`through`), wherever in its value they are.
 */
export type Changes = Readonly<Record<string, unknown>>

export const partyOf = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** The value given for a field; null when there is none. */
export function given(changes: Changes, field: string | undefined): unknown {
  return field !== undefined && Object.hasOwn(changes, field) ? (changes[field] ?? null) : null
}

/** The names in every `through` inside the value of a link. A loop: the value comes from outside, however deep. */
function extraNames(value: unknown): ReadonlySet<string> {
  const names = new Set<string>()
  const todo = [value]
  while (todo.length > 0) {
    const node = todo.pop()
    if (typeof node !== 'object' || node === null) continue
    for (const [key, inner] of Object.entries(node as Record<string, unknown>)) {
      if (key !== 'through') todo.push(inner)
      else if (typeof inner === 'object' && inner !== null)
        Object.keys(inner).forEach((name) => names.add(name))
    }
  }
  return names
}

/** Every path the changes write: a link written with an extra field writes that field too. */
export function writtenPaths(type: CompiledType, changes: Changes): readonly string[] {
  const paths = Object.entries(changes).flatMap(([path, value]) => {
    const field = fieldAt(type, path)
    if (field?.kind !== 'link') return [path]
    const extra = [...extraNames(value)].map(
      (name) => field.inner.get(name)?.path ?? `${path}.${name}`,
    )
    return [path, ...extra]
  })
  return [...new Set(paths)]
}
