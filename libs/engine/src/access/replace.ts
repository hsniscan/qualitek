/**
 * Who may put another value where one stands, or empty the place (decision 0034 §7, `replace_by`). Asked by the one
 * writer of records, so the table, the form, a write of many and an import are all closed at once, and by whoever undoes
 * what somebody else has done. An empty place is written by whoever may write the field; so is one with a text in it
 * that does not fit.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, isObject, strings } from '@qualitek/definition/json'
import type { MayReplace } from '../records/import/contract.ts'
import { refuseFields } from './refusal.ts'
import type { Refusal } from './refusal.ts'
import type { CompiledAccess } from './types.ts'

type ReplaceBy = ReadonlyMap<string, readonly string[]>

/** Where a field has fields of its own: a group, a table, a link with extra fields. */
const INNER = ['fields', 'columns', 'through'] as const

/** Record type -> path as in a role's field list -> the roles. */
export function compileReplaceBy(definition: JsonObject): ReadonlyMap<string, ReplaceBy> {
  const own = (
    path: string,
    field: JsonValue,
  ): readonly (readonly [string, readonly string[]])[] =>
    has(field, 'replace_by') ? [[path, strings(get(field, 'replace_by'))]] : []
  const found = entries(get(definition, 'record_types')).map(([type, def]) => {
    const all = [...entries(get(def, 'fields')), ...entries(get(def, 'field_groups'))]
    const fields = all.flatMap(([name, field]) => [
      ...own(name, field),
      ...INNER.flatMap((inner) =>
        entries(get(field, inner)).flatMap(([part, value]) =>
          isObject(value) ? own(`${name}.${part}`, value) : [],
        ),
      ),
    ])
    return [type, new Map(fields)] as const
  })
  return new Map(found.filter(([, fields]) => fields.size > 0))
}

type DecidedTogether = CompiledAccess['decidedTogether']

/** Record type -> field -> the group it is in, as `decided_together` has it. */
export function compileDecidedTogether(definition: JsonObject): DecidedTogether {
  const found = entries(get(definition, 'record_types')).map(([type, def]) => {
    const groups = arr(get(def, 'decided_together')).map(strings)
    return [
      type,
      new Map(groups.flatMap((all) => all.map((name) => [name, all] as const))),
    ] as const
  })
  return new Map(found.filter(([, groups]) => groups.size > 0))
}

/** The fields whose values wait for a yes together with one of `path`, itself among them. */
export const decidedWith = (
  { decidedTogether }: Pick<CompiledAccess, 'decidedTogether'>,
  type: string,
  path: string,
): readonly string[] => decidedTogether.get(type)?.get(path) ?? [path]

/** The lists of roles a place asks: that of the field and that of the group it is in; none: nobody is asked. */
export function replacersOf(
  { replaceBy }: Pick<CompiledAccess, 'replaceBy'>,
  type: string,
  path: string,
): readonly (readonly string[])[] {
  const fields = replaceBy.get(type)
  const [name = ''] = path.split('.')
  return [...new Set([name, path])].flatMap((one) => {
    const roles = fields?.get(one)
    return roles === undefined ? [] : [roles]
  })
}

/**
 * Whether the person may replace what stands there without anybody's yes. Being the owner of the account gives nothing
 * here, as it gives no right to write a record.
 */
export const mayReplace: MayReplace = (access, type, path) =>
  replacersOf(access.compiled, type, path).every((roles) =>
    roles.some((role) => access.roles.has(role)),
  )

/** `paths`: those where something stands that the write ends or makes something else of; null: it may. */
export function notReplaced(
  access: Parameters<MayReplace>[0],
  type: string,
  paths: readonly string[],
): Refusal | null {
  const closed = [...new Set(paths)].filter((path) => !mayReplace(access, type, path)).sort()
  return refuseFields(closed.map((path) => ({ path, code: 'field_read_only' as const })))
}
