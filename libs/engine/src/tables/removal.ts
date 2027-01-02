/**
 * Why a column cannot be taken away (decision 0031, "6b-2'nin tarifi", Adım 5): what the field is, and what the project uses
 * it for. The use is not looked for word by word, as other records can have a field of the same id: the definition is
 * validated without the field, and what is wrong then is a place that uses it. Only what the validator is silent about is
 * asked here.
 */
import { accessModel } from '@qualitek/definition'
import type { AccessModel, FieldKey, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, isString, str, strings } from '@qualitek/definition/json'
import { leadsTo } from './column-lists.ts'
import { kindOf } from './field-places.ts'
import type { FieldOf } from './names.ts'
import type { RemovalPlace } from './refusal.ts'

const LISTS_OF_ROLES = ['editable_by', 'replace_by', 'roles']

/** What of the field itself keeps it; that it is in the key, or whose the record is, the validator says. */
export function keptByItself(
  definition: JsonObject,
  { type, field }: FieldOf,
): readonly RemovalPlace[] {
  const def = get(get(get(get(definition, 'record_types'), type), 'fields'), field)
  const own = str(get(def, 'type')) ?? ''
  const where = `record_types.${type}.fields.${field}`
  const isListed = LISTS_OF_ROLES.some((key) => has(def, key))
  const reasons: readonly (readonly [boolean, RemovalPlace])[] = [
    [own === 'link', { kind: 'link', where }],
    [get(def, 'required') === true, { kind: 'required', where }],
    [own === 'table' || isListed, { kind: 'rule', where }],
  ]
  return reasons.flatMap(([isSo, place]) => (isSo ? [place] : []))
}

/** `group_by` of a metric may ask for the day, the week or the month of a date. */
const withoutPeriod = (path: string): string => path.replace(/^(?:day|week|month):/u, '')

type Maybe = JsonValue | undefined
/** Whether a path of the records of a type leads to the field. */
type IsIt = (type: string, path: string) => boolean

/**
 * The validator is content when a filter of a dashboard is of the records of one of its parts, and says of what they are
 * grouped by only that the metric lets them.
 */
function dashboards(definition: JsonObject, isIt: IsIt): readonly string[] {
  return entries(get(definition, 'views')).flatMap(([id, view]): string[] => {
    if (get(view, 'type') !== 'dashboard') return []
    const parts = arr(get(view, 'parts')).map((part) => {
      const metric = get(get(definition, 'metrics'), str(get(part, 'metric')) ?? '')
      return { part, type: str(get(metric, 'record_type')) ?? '' }
    })
    const isFiltered = strings(get(view, 'filters')).some((path) =>
      parts.some(({ type }) => isIt(type, path)),
    )
    return [
      ...(isFiltered ? [`views.${id}.filters`] : []),
      ...parts.flatMap(({ part, type }, i) =>
        strings(get(part, 'group_by')).some((path) => isIt(type, withoutPeriod(path)))
          ? [`views.${id}.parts[${String(i)}]`]
          : [],
      ),
    ]
  })
}

const PERSON_IN = /^field:(.+)$/u

/** Who is told of a metric or by a schedule can be whoever a field names: nothing checks that there is such a field. */
function recipients(definition: JsonObject, isIt: IsIt): readonly string[] {
  const typeOf = (section: string, id: Maybe): Maybe =>
    get(get(get(definition, section), str(id) ?? ''), 'record_type')
  const lists: readonly { readonly where: string; readonly to: Maybe; readonly type: Maybe }[] = [
    ...entries(get(definition, 'metrics')).map(([id, metric]) => ({
      where: `metrics.${id}.target.notify`,
      to: get(get(metric, 'target'), 'notify'),
      type: get(metric, 'record_type'),
    })),
    ...arr(get(definition, 'schedules')).flatMap((schedule) => {
      const [send, notify] = ['send', 'notify'].map((key) => get(get(schedule, 'do'), key))
      const at = `schedules.${str(get(schedule, 'id')) ?? ''}`
      const ofTemplate = typeOf('templates', get(send, 'template'))
      const ofQueue = typeOf('workflows', get(notify, 'queue'))
      return [
        { where: `${at}.send.to`, to: get(send, 'to'), type: ofTemplate },
        { where: `${at}.notify.to`, to: get(notify, 'to'), type: ofQueue },
      ]
    }),
  ]
  return lists.flatMap(({ where, to, type }) => {
    const path = isString(to) ? PERSON_IN.exec(to)?.[1] : undefined
    return path !== undefined && isIt(str(type) ?? '', path) ? [where] : []
  })
}

/** The fields a condition asks for of the record at hand; those of other records the validator looks for. */
const askedIn = (condition: Maybe): readonly string[] => [
  ...strings([get(condition, 'field') ?? null]),
  ...[...arr(get(condition, 'all')), ...arr(get(condition, 'any')), get(condition, 'not')].flatMap(
    (one) => (one === undefined ? [] : askedIn(one)),
  ),
]

/** What an expression reads by its name; a text by itself in a case is the id of an option. */
function namesIn(node: Maybe): readonly string[] {
  if (isString(node)) return [node]
  const cases = arr(get(node, 'cases'))
  const values = cases.map((one) => get(one, 'value')).filter((one) => !isString(one))
  return [
    ...cases.flatMap((one) => askedIn(get(one, 'when'))),
    ...[...arr(get(node, 'args')), ...values].flatMap(namesIn),
  ]
}

/** The formula of a metric is made of other metrics. A field in it is not looked for by the validator. */
const formulas = (definition: JsonObject, isIt: IsIt): readonly string[] =>
  entries(get(definition, 'metrics')).flatMap(([id, metric]) => {
    const type = str(get(metric, 'record_type')) ?? ''
    const isRead = namesIn(get(metric, 'formula')).some((path) => isIt(type, path))
    return isRead ? [`metrics.${id}.formula`] : []
  })

/** What the validator does not say when the field is gone, or with an index that place of it. */
export function usedUnseen(
  definition: JsonObject,
  at: FieldOf & { readonly index?: number },
  model: AccessModel = accessModel(definition),
): readonly RemovalPlace[] {
  const name = at.index === undefined ? at.field : `${at.field}[${String(at.index)}]`
  const isIt: IsIt = (type, path) =>
    // of records nobody can tell, the name alone has to do
    type === '' ? path.split('.').includes(name) : leadsTo(model, type, path, at)
  return [dashboards, recipients, formulas]
    .flatMap((asked) => asked(definition, isIt))
    .map((where) => ({ kind: kindOf(definition, where), where }))
}

/**
 * Every field that is worked out from this one, by itself or through another: what the rights of the roles go by. Asked
 * when nothing else keeps the column, so that a use nobody else saw does not change who sees what.
 */
export function workedOutFrom(
  definition: JsonObject,
  { type, field }: FieldOf,
  { dependencies }: AccessModel = accessModel(definition),
): readonly RemovalPlace[] {
  const isIt = ([of, path]: FieldKey): boolean => of === type && path.split('.')[0] === field
  return Object.entries(dependencies).flatMap(([of, all]) =>
    Object.entries(all).flatMap(([path, { fields }]): RemovalPlace[] => {
      if (!fields.some(isIt) || (of === type && path === field)) return []
      return [{ kind: 'rule', where: `record_types.${of}.fields.${path}` }]
    }),
  )
}

/** What the validator says of the definition without the field: a place each. */
export const placeOfProblem = (definition: JsonObject, where: string): RemovalPlace => {
  const kind = kindOf(definition, where)
  if (where.includes('.new_row')) return { kind, where, part: 'new_row' }
  return /^record_types\.\w+\.archived_fields\./u.test(where)
    ? { kind, where, part: 'archived' }
    : { kind, where }
}
