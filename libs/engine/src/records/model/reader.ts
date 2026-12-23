/** Reads the values a condition asks for from a record that is being written, as it will be. */
import { GROUP_ITEM } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, isObject } from '@qualitek/definition/json'
import type { FieldError } from './errors.ts'
import { UNKNOWN } from './evaluate.ts'
import type { ReadValue } from './evaluate.ts'
import { rowId } from './ids.ts'
import { ownField } from './paths.ts'
import type { LinkField, RecordModel } from './types.ts'

export interface RecordAsWritten {
  readonly model: RecordModel
  /** `data` after the write. */
  readonly data: JsonObject
  readonly raw: Readonly<Record<string, unknown>>
  readonly isNew: boolean
  /** What was refused: such a value is not known. */
  readonly wrong: readonly FieldError[]
}

/** The records a link value of a request names, whatever its form. */
function targets(raw: unknown): readonly JsonValue[] {
  if (!isObject(raw)) return []
  const lists = Object.values(raw).flatMap((list) =>
    Array.isArray(list) ? (list as unknown[]) : [],
  )
  return [raw, ...lists].flatMap((one) => {
    const id = isObject(one) ? rowId(one['id']) : null
    return id === null ? [] : [id]
  })
}

/** Of a record that is there only the only link of a field is known, and only when the request writes it. */
function linkValue(
  { raw, isNew }: RecordAsWritten,
  name: string,
  { many }: LinkField,
): JsonValue | undefined | typeof UNKNOWN {
  if (!Object.hasOwn(raw, name)) return isNew ? undefined : UNKNOWN
  if (many) return isNew ? targets(raw[name]) : UNKNOWN
  return targets(raw[name])[0]
}

/** `item`: the item of the group the condition stands in. */
export function recordReader(record: RecordAsWritten): (item: string | null) => ReadValue {
  const { model, data, wrong } = record
  const isWrong = (path: string, item: string | null): boolean =>
    wrong.some((e) => e.path === path && (e.item ?? null) === item)
  return (current) => (asked) => {
    const path = current === null ? asked : asked.replace(GROUP_ITEM, current)
    const found = ownField(model, path)
    if (found === null || found.index !== null) return UNKNOWN
    const { field, item } = found
    if (isWrong(field.path, item)) return UNKNOWN
    if (field.type === 'closed' || field.type === 'table' || field.type === 'group') return UNKNOWN
    if (field.type === 'link') return linkValue(record, field.path, field)
    const [head = '', part = ''] = field.path.split('.')
    return item === null ? get(data, head) : get(get(get(data, head), item), part)
  }
}
