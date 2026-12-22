/**
 * What each field gives away (port of tools/visibility.py; decision 0014 §5, "Bulaşma"): a field worked out from a
 * hidden field is hidden too. For every computed and rolled-up field and every field with 'visible_when', all fields it
 * reads, followed to the end. It is not the validator's cycle graph (State.dep), which leaves out metrics, the link a
 * rollup walks and conditions over linked records. What counts as read is in that file's docstring.
 */
import { compareStr, truthy } from '../json/py.ts'
import {
  arr,
  entries,
  get,
  has,
  isArray,
  isObject,
  isString,
  keys,
  obj,
  str,
} from '../json/value.ts'
import type { JsonObject, Maybe } from '../json/value.ts'
import { createState, innerFields } from './model.ts'
import { quietResolve } from './resolve.ts'
import type { State } from './state.ts'

/** [record type, path]; the path is named as in a role's field list: field, group.field, link.extra_field. */
export type FieldKey = readonly [recordType: string, path: string]

export interface FieldDependencies {
  /** Every field this one is worked out from, directly or not, sorted. */
  readonly fields: readonly FieldKey[]
  /** Some dependency could not be followed: treat the field as hidden for every role with a hidden field. */
  readonly unresolved: boolean
}

/** Record type -> path of a derived or conditionally shown field -> what it depends on. */
export type VisibilityDependencies = Readonly<
  Record<string, Readonly<Record<string, FieldDependencies>>>
>

interface GroupScope {
  readonly id: string
  readonly fields: JsonObject
}

interface Roots {
  readonly this?: string | undefined
  readonly item?: string | undefined
}

/** Keys of a field condition that are not operators. */
const NOT_OPERATORS = ['field', 'each']

/** The fields one definition part reads. */
class Reads {
  readonly fields = new Map<string, FieldKey>()
  unresolved = false
  /** Metrics already read; they may name each other. */
  private readonly metrics = new Set<string>()
  private readonly v: State
  constructor(v: State) {
    this.v = v
  }

  private add(rt: string, path: string): void {
    this.fields.set(JSON.stringify([rt, path]), [rt, path])
  }

  /** Every field on the way of `path`; returns the record type a link at its end points to. */
  private path(rt: string | undefined, path: string): string | undefined {
    const segs = path.split('.')
    let end: string | undefined
    segs.forEach((_, i) => {
      const r = quietResolve(this.v, rt, segs.slice(0, i + 1).join('.'))
      if (r === undefined) {
        if (i === segs.length - 1) this.unresolved = true
        return
      }
      if (r.key === 'children') this.add(r.finalRt, 'parent')
      else this.add(r.owner, String(r.key))
      if (get(r.fdef, 'type') === 'table') this.addColumns(r.owner, String(r.key), r.fdef)
      end = r.fdef === null ? r.finalRt : str(get(r.fdef, 'to'))
    })
    return end
  }

  /** Who reads a table reads every column (no list can name the columns of a table inside a group). */
  private addColumns(rt: string, table: string, f: Maybe): void {
    if (table.includes('.')) return
    for (const column of keys(innerFields(f))) this.add(rt, `${table}.${column}`)
  }

  private value(x: Maybe, roots: Roots): void {
    if (isArray(x)) for (const i of x) this.value(i, roots)
    if (!isString(x)) return
    const dot = x.indexOf('.')
    const root = x.slice(0, Math.max(dot, 0))
    if (root === 'this' || root === 'item') this.path(roots[root], x.slice(dot + 1))
    // these roots have no meaning in a field's own conditions
    else if (root === 'source' || root === 'lookup') this.unresolved = true
  }

  /** `group`: bare names may mean fields of the same group item. */
  condition(c: Maybe, rt: string | undefined, roots: Roots, group?: GroupScope): void {
    if (!isObject(c)) return
    for (const sub of [...arr(get(c, 'all')), ...arr(get(c, 'any')), get(c, 'not')])
      this.condition(sub, rt, roots, group)
    const each = str(get(c, 'each'))
    const item = each === undefined ? undefined : this.path(rt, each)
    const inner = item === undefined ? roots : { ...roots, item }
    const field = str(get(c, 'field'))
    if (has(c, 'related')) this.condition(get(c, 'where'), str(get(c, 'related')), inner)
    else if (field !== undefined) {
      if (group !== undefined && rt !== undefined && has(group.fields, field))
        this.add(rt, `${group.id}.${field}`)
      else this.path(each === undefined ? rt : item, field)
      for (const [op, x] of entries(c)) if (!NOT_OPERATORS.includes(op)) this.value(x, inner)
    }
  }

  expression(e: Maybe, rt: string | undefined): void {
    if (isString(e)) {
      if (e !== 'today' && !e.startsWith('settings.')) this.path(rt, e)
      return
    }
    if (has(e, 'metric')) this.metric(get(e, 'metric'))
    for (const a of arr(get(e, 'args'))) this.expression(a, rt)
    for (const c of arr(get(e, 'cases'))) {
      this.condition(get(c, 'when'), rt, { this: rt })
      // a bare string is an option id, not a field
      if (!isString(get(c, 'value'))) this.expression(get(c, 'value'), rt)
    }
  }

  rollup(f: Maybe, rt: string): void {
    const metric = has(f, 'metric')
    const from = str(get(f, metric ? 'by' : 'from')) ?? ''
    const src = this.path(rt, from)
    if (metric) {
      this.metric(get(f, 'metric'))
      return
    }
    for (const x of [get(f, 'field'), get(f, 'order_by')]) {
      if (!isString(x)) continue
      if (x.startsWith('link.')) this.extraField(rt, from, x.slice(5))
      else this.path(src, x)
    }
    this.measure(src, get(f, 'measure'))
    this.condition(get(f, 'where'), src, { this: rt })
  }

  private extraField(rt: string, from: string, name: string): void {
    const dot = from.lastIndexOf('.')
    const owner = dot < 0 ? rt : from.slice(0, dot)
    const link = from.slice(dot + 1)
    if (has(innerFields(get(this.v.rts.get(owner)?.fields, link)), name))
      this.add(owner, `${link}.${name}`)
    else this.unresolved = true
  }

  private measure(rt: string | undefined, name: Maybe): void {
    if (!isString(name)) return
    const measures = rt === undefined ? undefined : this.v.rts.get(rt)?.measures
    if (!has(measures, name)) this.unresolved = true
    const source = get(measures, name)
    if (isString(source)) this.path(rt, source)
  }

  private metric(id: Maybe): void {
    const m = isString(id) ? get(this.v.metrics, id) : undefined
    if (m === undefined || !isString(id)) {
      this.unresolved = true
      return
    }
    if (this.metrics.has(id)) return
    this.metrics.add(id)
    const rt = str(get(m, 'record_type'))
    const roots = { this: rt }
    this.condition(get(m, 'where'), rt, roots)
    for (const part of [m, ...arr(get(m, 'variants'))]) {
      this.condition(get(part, 'when'), rt, roots)
      this.calculation(part, rt)
      for (const p of Object.values(obj(get(part, 'ratio')))) {
        this.calculation(p, rt)
        this.condition(get(p, 'where'), rt, roots)
      }
    }
    this.expression(get(m, 'formula'), rt)
  }

  private calculation(m: Maybe, rt: string | undefined): void {
    this.condition(get(m, 'count'), rt, { this: rt })
    for (const k of ['sum', 'avg', 'count_distinct']) {
      const path = get(m, k)
      if (isString(path)) this.path(rt, path)
    }
    this.measure(rt, get(m, 'measure'))
  }
}

// ----------------------------------------------------------------------------- the map
interface NamedField {
  readonly path: string
  readonly f: Maybe
  readonly group?: GroupScope
  /** The link or table this field is part of. */
  readonly container?: Maybe
}

/** Every field of a record type a role's list can name. */
function namedFields(rtDef: Maybe): NamedField[] {
  return [
    ...entries(get(rtDef, 'fields')).flatMap(([name, f]) => [
      { path: name, f },
      ...entries(innerFields(f)).map(([s, sf]) => ({
        path: `${name}.${s}`,
        f: sf,
        container: f,
      })),
    ]),
    ...entries(get(rtDef, 'field_groups')).flatMap(([id, gd]) => {
      const group = { id, fields: obj(get(gd, 'fields')) }
      return entries(group.fields).map(([s, f]) => ({ path: `${id}.${s}`, f, group }))
    }),
  ]
}

/** A part is never shown without its container, so it also carries what the container's condition reads. */
function readsOf(v: State, rt: string, { f, group, container }: NamedField): Reads | undefined {
  const type = get(f, 'type')
  const when = get(f, 'visible_when')
  const outer = get(container, 'visible_when')
  if (type !== 'computed' && type !== 'rollup' && !truthy(when) && !truthy(outer)) return undefined
  const reads = new Reads(v)
  if (type === 'computed') reads.expression(get(f, 'formula'), rt)
  else if (type === 'rollup') reads.rollup(f, rt)
  reads.condition(when, rt, { this: rt }, group)
  reads.condition(outer, rt, { this: rt })
  return reads
}

function compareKeys(a: FieldKey, b: FieldKey): number {
  return compareStr(a[0], b[0]) || compareStr(a[1], b[1])
}

/** Everything reachable from `start`, without `start` itself. */
function follow(direct: ReadonlyMap<string, Reads>, start: string): FieldDependencies {
  const found = new Map<string, FieldKey>()
  const todo = [start]
  let unresolved = false
  for (let key = todo.pop(); key !== undefined; key = todo.pop()) {
    const reads = direct.get(key)
    if (reads === undefined) continue
    unresolved ||= reads.unresolved
    for (const [k, field] of reads.fields) {
      if (found.has(k)) continue
      found.set(k, field)
      todo.push(k)
    }
  }
  found.delete(start)
  return { fields: [...found.values()].sort(compareKeys), unresolved }
}

/** The map of a validation run's state (needs only the reference model, not the checks). */
export function visibilityOf(v: State): VisibilityDependencies {
  const named = entries(get(v.d, 'record_types')).flatMap(([rt, r]) =>
    namedFields(r).flatMap((n) => {
      const reads = readsOf(v, rt, n)
      return reads === undefined ? [] : [{ key: [rt, n.path] as const, reads }]
    }),
  )
  const direct = new Map(named.map((n) => [JSON.stringify(n.key), n.reads]))
  const sorted = named.map((n) => n.key).sort(compareKeys)
  const types = [...new Set(sorted.map(([rt]) => rt))]
  const fieldsOf = (rt: string): Record<string, FieldDependencies> =>
    Object.fromEntries(
      sorted
        .filter((k) => k[0] === rt)
        .map((k) => [k[1], follow(direct, JSON.stringify(k))] as const),
    )
  return Object.fromEntries(types.map((rt) => [rt, fieldsOf(rt)]))
}

/** The map of a definition that has passed validateDefinition. */
export function visibilityDependencies(definition: JsonObject): VisibilityDependencies {
  return visibilityOf(createState(definition))
}
