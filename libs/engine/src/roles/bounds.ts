/**
 * How much one request may carry (decision 0014 §15). Asked before the schema: its work grows with what is in the
 * request, it goes down as deep as that does, and each of its problems names the way there. The walk stops at the first
 * limit and does not call itself, so nothing that fits in a body is too deep for it.
 */
import type { JsonValue } from '@qualitek/definition'
import { isArray, isObject } from '@qualitek/definition/json'

/**
 * Items of lists and values under a key, all together. A role that names every field of the three ready packages in
 * every list there is has about 3,000.
 */
export const MAX_CHANGE_PARTS = 5000
/**
 * Keys of one object; the longest has one for each record type, and there are 27 today. A patch copies the object once
 * for each of them.
 */
export const MAX_CHANGE_KEYS = 300
/** The deepest part of a change is an item of a list of fields: change, grants, list, type, item. */
export const MAX_CHANGE_DEPTH = 10
/** An id has at most 64 characters. */
export const MAX_CHANGE_KEY = 64

export type Excess = 'too_many_parts' | 'too_deep' | 'long_key'

/** What is too much about the value, or null. */
export function excessOf(value: JsonValue): Excess | null {
  let level: readonly JsonValue[] = [value]
  let parts = 0
  for (let depth = 0; level.length > 0; depth += 1) {
    if (depth > MAX_CHANGE_DEPTH) return 'too_deep'
    const next: JsonValue[] = []
    for (const node of level) {
      const keys = isObject(node) ? Object.keys(node) : []
      parts += isArray(node) ? node.length : keys.length
      if (parts > MAX_CHANGE_PARTS || keys.length > MAX_CHANGE_KEYS) return 'too_many_parts'
      if (keys.some((key) => key.length > MAX_CHANGE_KEY)) return 'long_key'
      if (isArray(node) || isObject(node)) for (const inner of Object.values(node)) next.push(inner)
    }
    level = next
  }
  return null
}
