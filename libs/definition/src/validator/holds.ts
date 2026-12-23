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

/** 'unresolved': where the value comes from cannot be followed, so nobody is given it. */
export type Holds = 'person' | 'party' | 'unresolved'

const HOLDERS: Readonly<Record<string, Holds>> = { user: 'person', party: 'party' }
const THIS = 'this.'
const OF_LINK = 'link.'

/** A field of a record type; undefined: it cannot be found. */
type Source = readonly [string, FieldDef] | undefined

/** The first one somebody is in; else the first one that cannot be followed. */
const worst = (all: readonly (Holds | undefined)[]): Holds | undefined =>
  all.find((one) => one !== undefined && one !== 'unresolved') ??
  all.find((one) => one !== undefined)

/**
 * The paths of the values a formula hands on: of its cases only the results, not what decides between them. Null for a
 * form of expression this does not know.
 */
function givenOn(formula: Maybe): readonly (string | null)[] {
  if (isString(formula)) {
    if (formula === 'today' || formula.startsWith('settings.')) return []
    return [formula.startsWith(THIS) ? formula.slice(THIS.length) : formula]
  }
  if (typeof formula === 'number' || has(formula, 'metric')) return []
  if (has(formula, 'op') && has(formula, 'args')) return arr(get(formula, 'args')).flatMap(givenOn)
  if (!has(formula, 'cases')) return [null]
  // a bare text as the value of a case is an option, not a field
  const values = arr(get(formula, 'cases')).map((c) => get(c, 'value'))
  return values.flatMap((value) => (isString(value) ? [] : givenOn(value)))
}

const found = (v: State, rt: string, path: string): Source => {
  const r = quietResolve(v, rt, path)
  return r?.fdef == null ? undefined : [r.owner, r.fdef]
}

/** The fields a rollup keeps one value of: one, or for the records below a record one of each type of them. */
function keptBy(v: State, rt: string, f: FieldDef): readonly Source[] {
  const [from, field] = [get(f, 'from'), get(f, 'field')]
  if (!isString(from) || !isString(field)) return [undefined]
  if (from === 'children') {
    const below = v.rts.get(rt)?.childrenOf ?? []
    return below.length === 0 ? [undefined] : below.map((child) => found(v, child, field))
  }
  const link = rollupLink(v, rt, from)
  const source = from.includes('.') ? from.slice(0, from.indexOf('.')) : get(link, 'to')
  if (link === undefined || !isString(source)) return [undefined]
  if (!field.startsWith(OF_LINK)) return [found(v, source, field)]
  const extra = field.slice(OF_LINK.length)
  const through = obj(get(link, 'through'))
  return [has(through, extra) ? [source, obj(through[extra])] : undefined]
}

/** A rollup that counts or adds up holds a number, and so does one of a measure or a metric. */
function isKept(f: FieldDef): boolean {
  const aggregate = get(f, 'aggregate')
  return isString(aggregate) && VALUE_AGGS.has(aggregate) && !has(f, 'measure')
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
  const follow = (source: Source): Holds | undefined =>
    source === undefined ? 'unresolved' : holdsOf(v, source[0], source[1], seen)
  if (type === 'rollup') return isKept(f) ? worst(keptBy(v, rt, f).map(follow)) : undefined
  if (type !== 'computed') return undefined
  return worst(
    givenOn(get(f, 'formula')).map((path) =>
      follow(path === null ? undefined : found(v, rt, path)),
    ),
  )
}
