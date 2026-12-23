/**
 * How a rule finds rows of its rule table (port of tools/lookups.py; decision 0023 §4): 'lookup.match'. What each entry
 * means and why it is checked is in that file's docstring. What the rule writes of the rows: lookup-writes.ts.
 */
import { pyStr, truthy } from '../json/py.ts'
import { arr, entries, get, has, isString, strings } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { saidFields } from './reads-as.ts'
import { err } from './state.ts'
import type { FieldDef, RecordModel, State } from './state.ts'

const ORDERED = ['number', 'date', 'datetime']

/** A record type with the fields it has. */
export interface Side {
  readonly type: string
  readonly model: RecordModel
}

/** The field of the record. */
export const matchField = (m: JsonValue): string => pyStr(isString(m) ? m : get(m, 'field'))

/** The fields of the row the entry reads. */
export const rowFields = (m: JsonValue): readonly string[] =>
  isString(m) ? [m] : ['in', 'from', 'to'].map((k) => get(m, k)).filter(isString)

export const typeOf = (f: FieldDef): string => pyStr(get(f, 'type'))
export const isOrdered = (f: FieldDef): boolean =>
  ORDERED.includes(typeOf(f)) || (typeOf(f) === 'computed' && truthy(get(f, 'unit')))

/** What values of the field are compared as, in words; undefined when it is not known. */
export function kindOf(f: FieldDef): string | undefined {
  const type = typeOf(f)
  if (type === 'choice') return `choice of '${pyStr(get(f, 'options'))}'`
  if (type === 'link') return `link to '${pyStr(get(f, 'to'))}'`
  const unit = get(f, 'unit')
  if ((type === 'number' || type === 'computed') && truthy(unit))
    return `number in '${pyStr(unit)}'`
  return type === 'computed' || type === 'rollup' || type.startsWith('_') ? undefined : type
}

const fieldOf = ({ model }: Side, name: string): FieldDef | undefined =>
  Object.hasOwn(model.fields, name) ? model.fields[name] : undefined

/** `w`: the place of the rule. */
export function checkLookup(
  v: State,
  w: string,
  rule: JsonObject,
  record: Side,
  table: Side,
): void {
  const lookup = get(rule, 'lookup')
  const match = arr(get(lookup, 'match'))
  for (const m of match) {
    checkMatch(v, `${w}.lookup.match`, record, table, m)
    checkTrigger(v, `${w}.on`, rule, record, matchField(m))
  }
  if (match.some((m) => !isString(m)) && !has(lookup, 'prefer')) {
    const message = "several rows can fit; 'prefer' has to say which counts"
    err(v, `${w}.lookup`, 'lookup_prefer_missing', message)
  }
  checkSaid(v, `${w}.lookup.match`, match, table)
}

function checkMatch(v: State, where: string, record: Side, table: Side, m: JsonValue): void {
  const name = matchField(m)
  const field = fieldOf(record, name)
  if (field === undefined) {
    const message = `'${name}' is not a field of '${record.type}'`
    err(v, where, 'lookup_match_unknown_field', message)
  } else if (truthy(get(field, 'many'))) {
    const message = `'${name}' of '${record.type}' holds several values and cannot be looked up by`
    err(v, where, 'lookup_match_many', message)
  }
  const from = get(m, 'from')
  if (isString(from) && from === get(m, 'to'))
    err(v, where, 'lookup_match_same_end', `'${from}' is both ends of the range`)
  for (const rowName of rowFields(m)) {
    const row = fieldOf(table, rowName)
    if (row === undefined) {
      const message = `'${rowName}' is not a field of rule table '${table.type}'`
      err(v, where, 'lookup_match_unknown_table_field', message)
    } else {
      checkPair(v, where, m, [name, field], [rowName, row])
    }
  }
}

function checkPair(
  v: State,
  where: string,
  m: JsonValue,
  [name, field]: readonly [string, FieldDef | undefined],
  [rowName, row]: readonly [string, FieldDef],
): void {
  const kind = field === undefined ? undefined : kindOf(field)
  const rowKind = kindOf(row)
  const listed = has(m, 'in')
  const several = truthy(get(row, 'many'))
  if (listed && !several) {
    const message = `'${rowName}' holds one value; 'in' needs a field that holds several`
    err(v, where, 'lookup_match_many', message)
  } else if (several && !listed) {
    const message = `'${rowName}' holds several values; name it with 'in'`
    err(v, where, 'lookup_match_many', message)
  } else if (!listed && !isString(m) && !isOrdered(row)) {
    const message = `'${rowName}' (${rowKind ?? typeOf(row)}) has no order; 'from' and 'to' need a number or a date`
    err(v, where, 'lookup_match_no_order', message)
  } else if (kind !== undefined && rowKind !== undefined && kind !== rowKind) {
    const message = `'${name}' (${kind}) cannot be compared with '${rowName}' (${rowKind})`
    err(v, where, 'lookup_match_kind', message)
  }
}

function checkTrigger(v: State, where: string, rule: JsonObject, record: Side, name: string): void {
  const on = strings(get(rule, 'on'))
  const follows = on.some((t) => t === 'create' || t === 'update' || t.startsWith('update:'))
  if (!follows || fieldOf(record, name) === undefined) return
  if (on.includes('update') || on.includes(`update:${name}`)) return
  const message = `looks up by '${name}' but does not run when it changes; add 'update:${name}'`
  err(v, where, 'lookup_trigger_missing', message)
}

/** A form of the table that says its row in a sentence says every field of the row the rule asks for. */
function checkSaid(v: State, where: string, match: readonly JsonValue[], table: Side): void {
  const asked = new Set(
    match.flatMap(rowFields).filter((name) => fieldOf(table, name) !== undefined),
  )
  for (const [viewId, view] of entries(v.views)) {
    const sentence = get(view, 'reads_as')
    const isForm = get(view, 'type') === 'form' && get(view, 'record_type') === table.type
    if (!isForm || sentence === undefined) continue
    const said = saidFields(v, sentence)
    for (const name of asked) {
      if (said.has(name)) continue
      const message = `looks for '${name}', which the sentence of form '${viewId}' does not say`
      err(v, where, 'lookup_match_not_said', message)
    }
  }
}
