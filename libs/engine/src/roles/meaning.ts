/**
 * When two ways of writing a role say the same (decision 0014 §13): the order of keys, of modules, of actions and of
 * fields in a list says nothing, nor does an empty list or a power written as false. A change that changes nothing makes
 * no version, so a role keeps the way it is written wherever the new one means the same.
 */
import { jsonEqual } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, has, isObject, keys, strings } from '@qualitek/definition/json'
import { rolePlaces } from './role-lists.ts'

type Maybe = JsonValue | undefined

/** Record type -> actions or fields. */
const MAPS = ['records', 'hidden_fields', 'readonly_fields', 'visible_fields']
/** Naming no field at all as the only ones the role sees hides them all. */
const EMPTY_COUNTS = 'visible_fields'

function settleSet(old: Maybe, next: Maybe): JsonValue {
  const [was, is] = [strings(old), strings(next)]
  return [...was.filter((x) => is.includes(x)), ...is.filter((x) => !was.includes(x))]
}

/** An empty list that was written stays; one that has become empty is not written. */
function settleMap(name: string, old: Maybe, next: Maybe): Maybe {
  const says = (map: Maybe, type: string): boolean =>
    has(map, type) && (name === EMPTY_COUNTS || strings(get(map, type)).length > 0)
  const kept = keys(old).filter((type) => says(old, type) === says(next, type))
  const added = keys(next).filter((type) => says(next, type) && !kept.includes(type))
  const types = [...kept, ...added]
  if (types.length > 0)
    return Object.fromEntries(types.map((t) => [t, settleSet(get(old, t), get(next, t))]))
  const wasEmpty = old !== undefined && keys(old).length === 0
  return wasEmpty || name === 'records' ? {} : undefined
}

/** `next` written like `old` wherever the two mean the same. */
export function settle(old: JsonObject, next: JsonObject): JsonObject {
  const names = [...new Set([...keys(old), ...keys(next)])]
  const pairs = names.flatMap((name): [string, JsonValue][] => {
    const [was, is] = [get(old, name), get(next, name)]
    const value = settled(name, was, is)
    return value === undefined ? [] : [[name, value]]
  })
  return Object.fromEntries(pairs)
}

function settled(name: string, was: Maybe, is: Maybe): Maybe {
  if (name === 'modules') return settleSet(was, is)
  if (MAPS.includes(name)) return settleMap(name, was, is)
  if (name === 'manage_users' && (was ?? false) === (is ?? false)) return was
  return was !== undefined && is !== undefined && jsonEqual(was, is) ? was : is
}

const sameRole = (a: Maybe, b: Maybe): boolean =>
  isObject(a) && isObject(b) ? jsonEqual(a, settle(a, b)) : a === b

/** Roles that say something else, are in other lists, are new or gone; sorted. */
export function changedRoles(before: JsonObject, after: JsonObject): readonly string[] {
  const [was, is] = [get(before, 'roles'), get(after, 'roles')]
  const seats = (definition: JsonObject): readonly string[] =>
    rolePlaces(definition).flatMap(({ at, roles }) => roles.map((id) => `${id} ${at}`))
  const [had, now] = [new Set(seats(before)), new Set(seats(after))]
  const moved = [...had, ...now].filter((seat) => !had.has(seat) || !now.has(seat))
  const written = [...keys(was), ...keys(is)].filter((id) => !sameRole(get(was, id), get(is, id)))
  return [...new Set([...moved.map((seat) => seat.split(' ')[0] ?? ''), ...written])].sort()
}
