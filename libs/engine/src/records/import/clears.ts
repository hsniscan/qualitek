/**
 * Values the person deleted in a file that was taken out of the table (decision 0035 §6). They are named by their paths
 * and never by an empty cell, which says nothing in any other file. One rule for the comparison and for the part that is
 * written. Pure.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { fieldAt } from '../../access/fields.ts'
import type { Access } from '../../access/types.ts'
import { checkWrite } from '../model/check.ts'
import type { Clock } from '../model/clock.ts'
import { ownField } from '../model/paths.ts'
import { isOpenList } from '../model/texts.ts'
import type { RecordModel } from '../model/types.ts'
import { recordNow } from '../write/open-rows.ts'
import type { Standing } from '../write/standing.ts'
import type { NotClearedWhy } from './contract.ts'

const groupOf = (model: RecordModel, item: string): string | null =>
  [...model.fields].find(([, field]) => field.type === 'group' && field.items.has(item))?.[0] ??
  null

/** The changes with these places emptied; null: one of them is not known, or is given a value as well. */
export function withCleared(
  model: RecordModel,
  changes: JsonObject,
  clears: readonly string[],
): JsonObject | null {
  const all: Record<string, JsonValue> = { ...changes }
  for (const path of clears) {
    const found = ownField(model, path)
    if (found === null) return null
    const { field, item, index } = found
    if (item !== null) {
      const group = groupOf(model, item)
      if (group === null) return null
      const items = isObject(all[group]) ? all[group] : {}
      const parts = isObject(items[item]) ? items[item] : {}
      const part = path.slice(item.length + 1)
      if (Object.hasOwn(parts, part)) return null
      all[group] = { ...items, [item]: { ...parts, [part]: null } }
    } else if (field.type === 'link' && index !== null) {
      const name = path.slice(0, path.indexOf('['))
      const change = all[name] ?? { set: [] }
      const set = isObject(change) ? change['set'] : undefined
      if (!Array.isArray(set)) return null
      const before = set as readonly JsonValue[]
      if (before.some((one) => isObject(one) && one['slot'] === index)) return null
      all[name] = { set: [...before, { slot: index, id: null }] }
    } else {
      if (Object.hasOwn(all, path)) return null
      all[path] = isOpenList(field) ? { replace: [] } : null
    }
  }
  return all
}

/** Whether a link the person is not told of stands in the place. */
function hidesLink({ links }: Standing, name: string, index: number | null): boolean {
  return (links ?? []).some(
    ({ field, position, isSeen }) =>
      field === name && !isSeen && (index === null || position === index),
  )
}

/** Why the place is not emptied by an upload, whoever asks for it; null: the rights are asked next. */
export function whyNotCleared(
  access: Access,
  model: RecordModel,
  standing: Standing,
  path: string,
  clock: Clock,
): NotClearedWhy | null {
  const found = ownField(model, path)
  if (found === null) return 'no_right'
  const { field, index, item } = found
  if (model.key.some((part) => part.field === path)) return 'number'
  // without its company the record would be closed to those whose it is (decision 0014 §6)
  if (field.type === 'party') return 'party'
  // what was uploaded there is a source, and an upload never takes one away (decision 0034 §5)
  if (fieldAt(access.compiled.types.get(model.id), field.path)?.loaded !== undefined)
    return 'loaded'
  if (field.type === 'link' && item === null && hidesLink(standing, field.path, index))
    return 'hidden'
  const raw = withCleared(model, {}, [path])
  const checked = checkWrite({
    ...{ model, id: standing.id, raw, loads: true, sees: standing.view.shows, clock },
    now: recordNow(model, standing),
  })
  const errors = checked.ok ? checked.open.missingNow() : checked.errors
  if (errors.some(({ code }) => code === 'required')) return 'required'
  return errors.length > 0 ? 'no_right' : null
}
