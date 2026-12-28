// The type and the record in the address of a record route.
import { parseId } from '../projects/ids.ts'
import type { Validated } from '../projects/project-route.ts'
import type { RawParams } from '../projects/route-params.ts'

export interface OneType {
  readonly type: string
}
export interface OneRecord extends OneType {
  readonly id: string
}

/** As the schema writes an id. What no definition can hold is no question about this one. */
export const TYPE = /^[a-z][a-z0-9_]{0,63}$/

export function typeParams({ path }: RawParams): Validated<OneType> {
  const type = path['type'] ?? ''
  return TYPE.test(type)
    ? { ok: true, value: { type } }
    : { ok: false, fields: [{ field: 'type', rule: 'invalid' }] }
}

export function oneRecordParams({ path }: RawParams): Validated<OneRecord> {
  const [type, id] = [path['type'] ?? '', parseId(path['id'])]
  const isType = TYPE.test(type)
  if (isType && id !== null) return { ok: true, value: { type, id } }
  const wrong = [...(isType ? [] : ['type']), ...(id === null ? ['id'] : [])]
  return { ok: false, fields: wrong.map((field) => ({ field, rule: 'invalid' })) }
}
