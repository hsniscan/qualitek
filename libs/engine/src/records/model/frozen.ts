/** Maps and sets that every request shares: a write is an error, not a surprise for the next request. */
const refused = (): never => {
  throw new TypeError('records: a compiled definition is never changed')
}

function closed<T extends object>(target: T, ...writes: readonly string[]): T {
  for (const name of writes) Object.defineProperty(target, name, { value: refused })
  return Object.freeze(target)
}

export const frozenMap = <K, V>(entries: Iterable<readonly [K, V]>): ReadonlyMap<K, V> =>
  closed(new Map(entries), 'set', 'delete', 'clear')

export const frozenSet = <T>(items: Iterable<T>): ReadonlySet<T> =>
  closed(new Set(items), 'add', 'delete', 'clear')

/** Freezes `value` and everything in it, through maps and sets too; those made here cannot be written any more. */
export function deepClosed<T>(value: T): T {
  if (typeof value !== 'object' || value === null || value instanceof RegExp) return value
  const inside: readonly unknown[] =
    value instanceof Map || value instanceof Set ? [...value.values()] : Object.values(value)
  inside.forEach((one) => deepClosed(one))
  return Object.freeze(value)
}
