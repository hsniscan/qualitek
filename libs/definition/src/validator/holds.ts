/**
 * Whether the value of a field is a person or a party (decision 0019 §7). Such a value is an id, and an id given to
 * somebody of another party tells them who it was: whoever shows the field must translate it. A value that is kept or
 * worked out from such a field counts too, and rather once too often: what the translation does not know is left out.
 */
import { arr, get, has, isObject, isString, obj } from '../json/value.ts'
import type { Maybe } from '../json/value.ts'
import { quietResolve } from './resolve.ts'
import { rollupLink, VALUE_AGGS } from './rollups.ts'
import type { FieldDef, State } from './state.ts'

export type Holds = 'person' | 'party'

const HOLDERS: Readonly<Record<string, Holds>> = { user: 'person', party: 'party' }
const THIS = 'this.'
const OF_LINK = 'link.'

/** The values a formula hands on: of its cases only the results, not what decides between them. */
function givenOn(formula: Maybe): readonly string[] {
  if (isString(formula)) return [formula.startsWith(THIS) ? formula.slice(THIS.length) : formula]
  if (!isObject(formula)) return []
  // a bare text as the value of a case is an option, not a field
  const values = arr(get(formula, 'cases')).map((c) => get(c, 'value'))
  return [...arr(get(formula, 'args')), ...values.filter((x) => !isString(x))].flatMap(givenOn)
}

/** The record type whose field a rollup keeps one value of, and that field. */
function keptBy(v: State, rt: string, f: FieldDef): readonly [string, Maybe] | undefined {
  const [from, field, aggregate] = [get(f, 'from'), get(f, 'field'), get(f, 'aggregate')]
  if (!isString(from) || !isString(field) || !isString(aggregate)) return undefined
  const link = rollupLink(v, rt, from)
  if (!VALUE_AGGS.has(aggregate) || link === undefined) return undefined
  const source = from.includes('.') ? from.slice(0, from.indexOf('.')) : get(link, 'to')
  if (!isString(source)) return undefined
  if (field.startsWith(OF_LINK)) {
    const extra = field.slice(OF_LINK.length)
    const through = obj(get(link, 'through'))
    return [source, has(through, extra) ? through[extra] : undefined]
  }
  const r = quietResolve(v, source, field)
  return r === undefined ? undefined : [r.owner, r.fdef ?? undefined]
}

/**
 * `seen`: the fields looked at so far, each once: one found empty is not asked again, and a definition from before the
 * validator refused a field worked out from itself does not hang here.
 */
export function holdsOf(
  v: State,
  rt: string,
  f: Maybe,
  seen: Set<FieldDef> = new Set<FieldDef>(),
): Holds | undefined {
  const type = get(f, 'type')
  if (!isObject(f) || !isString(type) || seen.has(f)) return undefined
  if (Object.hasOwn(HOLDERS, type)) return HOLDERS[type]
  seen.add(f)
  if (type === 'rollup') {
    const kept = keptBy(v, rt, f)
    return kept === undefined ? undefined : holdsOf(v, kept[0], kept[1], seen)
  }
  if (type !== 'computed') return undefined
  for (const path of givenOn(get(f, 'formula'))) {
    const r = quietResolve(v, rt, path)
    const holds = r === undefined ? undefined : holdsOf(v, r.owner, r.fdef ?? undefined, seen)
    if (holds !== undefined) return holds
  }
  return undefined
}
