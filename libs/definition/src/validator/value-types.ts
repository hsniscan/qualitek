/**
 * Type checks for values in conditions (port of tools/value_types.py; İş 1, known limit a). The rules are in that
 * file's docstring and in docs/06-paket-yazimi-notlari.md.
 */
import { pyStr } from '../json/py.ts'
import { get, isArray, isString } from '../json/value.ts'
import type { JsonValue, Maybe } from '../json/value.ts'
import { quietResolve } from './resolve.ts'
import { valueDef } from './rollups.ts'
import { err } from './state.ts'
import type { Ctx, FieldDef, State } from './state.ts'

type Kind = 'number' | 'text' | 'date' | 'datetime' | 'boolean' | 'choice'

const NUMERIC_AGGS = new Set(['count', 'sum', 'avg', 'percent', 'count_distinct'])
const ORDER_OPS = new Set(['gt', 'gte', 'lt', 'lte'])
const ORDERED_KINDS = new Set<Kind>(['number', 'date', 'datetime'])
const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/
const DATETIME_RE =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?(Z|[+-][0-9]{2}:[0-9]{2})?)?$/
const FIELD_REF_ROOTS = ['this.', 'source.', 'item.', 'lookup.']
const NON_LITERALS = new Set(['this', 'source', 'item', '{method}'])
const SETTING_KIND: Readonly<Record<string, Kind | 'text_list'>> = {
  number: 'number',
  integer: 'number',
  boolean: 'boolean',
  text: 'text',
  choice: 'choice',
  text_list: 'text_list',
}

/** Kind of the value a field holds, or undefined when it is not checked. */
export function fieldKind(f: FieldDef | null | undefined): Kind | undefined {
  if (f === null || f === undefined || Object.keys(f).length === 0) return undefined
  const t = get(f, 'type')
  if (t === 'number') return 'number'
  if (t === 'text' || t === 'long_text') return 'text'
  if (t === 'date' || t === 'datetime' || t === 'boolean') return t
  if (t === 'choice' || t === '_state' || t === '_enum' || t === 'party') return 'choice'
  if (t === 'rollup' && NUMERIC_AGGS.has(pyStr(get(f, 'aggregate')))) return 'number'
  const options = get(f, 'options')
  if (t === 'computed' && options !== undefined && options !== null && options !== '')
    return 'choice'
  return undefined
}

function isStringKind(k: string): boolean {
  return k === 'text' || k === 'choice'
}

/** Python matches `\d` against Unicode digits; ASCII is the documented form and what both accept here. */
function fullmatch(re: RegExp, s: string): boolean {
  return re.test(s) && !s.endsWith('\n')
}

export function literalProblem(x: Maybe, kind: Kind): string | undefined {
  if (x === null || x === undefined) return undefined
  if (typeof x === 'boolean') {
    return kind === 'boolean'
      ? undefined
      : `boolean value does not match the field's type (${kind})`
  }
  if (typeof x === 'number') {
    return kind === 'number' ? undefined : `number value does not match the field's type (${kind})`
  }
  if (typeof x === 'string') {
    if (isStringKind(kind)) return undefined
    if (kind === 'date')
      return fullmatch(DATE_RE, x) ? undefined : `text value '${x}' is not a date (YYYY-MM-DD)`
    if (kind === 'datetime') {
      return fullmatch(DATETIME_RE, x)
        ? undefined
        : `text value '${x}' is not a date or date-time (ISO 8601)`
    }
    return `text value '${x}' does not match the field's type (${kind})`
  }
  return undefined
}

function norm(k: string): string {
  return isStringKind(k) ? 'string' : k === 'date' || k === 'datetime' ? 'time' : k
}

function kindsMatch(a: string, b: string): boolean {
  return norm(a) === norm(b)
}

function settingProblem(setting: Maybe, op: string, kind: Kind): string | undefined {
  if (setting === undefined || setting === null) return undefined
  const type = get(setting, 'type')
  const sk = isString(type) ? SETTING_KIND[type] : undefined
  if (sk === undefined) return undefined
  let ok: boolean
  if (sk === 'text_list') ok = op === 'in' && isStringKind(kind)
  else if (op === 'in') ok = false
  else if (kind === 'date' || kind === 'datetime') ok = true
  else ok = kindsMatch(sk, kind)
  return ok
    ? undefined
    : `setting of type '${pyStr(type)}' does not match the field's type (${kind}) with '${op}'`
}

function refProblem(v: State, x: string, kind: Kind, ctx: Ctx): string | undefined {
  const dot = x.indexOf('.')
  const root = dot >= 0 ? x.slice(0, dot) : x
  const rest = dot >= 0 ? x.slice(dot + 1) : ''
  const roots: Readonly<Record<string, string | undefined>> = {
    this: ctx.this,
    source: ctx.source,
    item: ctx.item,
    lookup: ctx.lookup,
  }
  const rt = roots[root]
  if (rt === undefined || rest === '') return undefined
  const r = quietResolve(v, rt, rest)
  if (r === undefined) return undefined
  const other = fieldKind(valueDef(v, r.owner, r.fdef))
  if (other === undefined || kindsMatch(kind, other)) return undefined
  return `'${x}' is a ${other} field; it does not match the field's type (${kind})`
}

function valueProblem(
  v: State,
  op: string,
  x: JsonValue,
  kind: Kind,
  ctx: Ctx,
): string | undefined {
  if (isString(x)) {
    if (x.startsWith('settings.')) {
      const name = x.slice(9)
      return settingProblem(
        Object.hasOwn(v.settings, name) ? v.settings[name] : undefined,
        op,
        kind,
      )
    }
    if (x === 'today') {
      return kind === 'date' || kind === 'datetime'
        ? undefined
        : `'today' does not match the field's type (${kind})`
    }
    if (NON_LITERALS.has(x) || x.startsWith('link.')) return undefined
    if (FIELD_REF_ROOTS.some((r) => x.startsWith(r))) return refProblem(v, x, kind, ctx)
  }
  return literalProblem(x, kind)
}

/** Report values of a condition operator that do not fit the compared field's type. */
export function checkValueTypes(
  v: State,
  where: string,
  op: string,
  val: Maybe,
  fdef: FieldDef | null | undefined,
  ctx: Ctx,
): void {
  const kind = fieldKind(fdef)
  if (kind === undefined || op === 'contains' || op === 'shares') return
  if (ORDER_OPS.has(op) && !ORDERED_KINDS.has(kind)) {
    err(
      v,
      where,
      'value_type_order_operator',
      `operator '${op}' needs a number, date or datetime field, not a ${kind} field`,
    )
    return
  }
  for (const x of isArray(val) ? val : [val ?? null]) {
    const problem = valueProblem(v, op, x, kind, ctx)
    if (problem !== undefined) err(v, where, 'value_type_mismatch', problem)
  }
}
