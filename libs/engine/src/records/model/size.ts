/** How much a request carries, asked before anything in it is read (decision 0019 §4). */
import { LIMITS } from './limits.ts'

/**
 * The single values in `raw`; null when they, or the characters of all texts and names, are more than one record may
 * have. A loop, for a request may be nested as deep as it is long; it stops at the limit.
 */
export function sizeOf(raw: unknown): number | null {
  const { values, characters } = LIMITS.record
  const todo: unknown[] = [raw]
  // a container counts as well: a list of empty lists is as much work as one of values
  let [count, containers, length] = [0, 0, 0]
  while (todo.length > 0) {
    const one = todo.pop()
    if (typeof one === 'string') length += one.length
    if (typeof one === 'object' && one !== null) {
      const names = Array.isArray(one) ? [] : Object.keys(one)
      length += names.reduce((n, name) => n + name.length, 0)
      const inside: readonly unknown[] = Object.values(one)
      containers += 1
      if (inside.length > values) return null
      for (const inner of inside) todo.push(inner)
    } else count += 1
    if (count > values || containers > values || length > characters) return null
  }
  return count
}
