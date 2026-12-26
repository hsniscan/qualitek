/**
 * What typing into a table asks of the definition (decision 0024 §3, §5; port of tools/cell_entry.py): the fields that
 * tell two records in a list apart (`describe`), and what a new row begins with (`new_row`), also of the record it is
 * linked to (`from`).
 */
import { pyStr, truthy } from '../json/py.ts'
import { arr, get, has, isObject, isString, obj } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { ENGINE_FIELDS, recordTypeDef } from './model.ts'
import { GROUP_ITEM, groupField, isGroupItem, tryResolve } from './resolve.ts'
import { err, note } from './state.ts'
import type { FieldDef, State } from './state.ts'

/** Kinds with one short text a list can show beside the key. */
const SHOWN_BESIDE = [
  ...['text', 'number', 'range', 'date', 'datetime', 'boolean', 'choice', 'party', 'sequence'],
]
/** Kinds no cell is typed into: worked out, or set in a place of their own. */
const NOT_TYPED = ['rollup', 'computed', 'sequence', '_state', '_enum', 'file', 'photo', 'table']

export function checkDescribe(v: State, w: string, rt: string, r: JsonValue): void {
  if (!has(r, 'describe')) return
  const at = `${w}.describe`
  const key = arr(get(r, 'key'))
  if (key.length === 0)
    err(v, at, 'describe_without_key', 'records without a key are never chosen from a list')
  for (const name of arr(get(r, 'describe'))) {
    const f = get(get(r, 'fields'), pyStr(name))
    const type = pyStr(get(f, 'type'))
    if (f === undefined) {
      err(v, at, 'describe_unknown_field', `'${pyStr(name)}' is not a field of '${rt}'`)
      continue
    }
    note(v, at, ['field', rt, pyStr(name)])
    if (key.includes(name)) {
      err(v, at, 'describe_in_key', `'${pyStr(name)}' is in the key, which is shown anyway`)
    } else if (!SHOWN_BESIDE.includes(type)) {
      const message = `'${pyStr(name)}' cannot be shown beside the key (${type}); only ${SHOWN_BESIDE.join(', ')} fields can`
      err(v, at, 'describe_field_kind', message)
    }
  }
}

interface Table {
  readonly v: State
  readonly rt: string
  readonly view: JsonObject
}

/** Whether the view has the field of the record itself as a column; `group`: the one it is in. */
function isColumn({ view }: Table, path: string, group: string | undefined): boolean {
  const added = arr(get(view, 'extensions')).flatMap((one) => arr(get(one, 'fields')))
  const [item = ''] = path.split('.')
  if (item === GROUP_ITEM) return false
  return [...arr(get(view, 'columns')), ...added].some((column) => {
    if (isObject(column)) return group !== undefined && get(column, 'group') === group
    if (column === path) return true
    return (
      group !== undefined && [`group:${group}`, `group:${group}:${item}`].includes(column as string)
    )
  })
}

const isWrittenByEngine = (path: string, f: FieldDef): boolean =>
  has(ENGINE_FIELDS, path) || get(f, '_engine') === true || has(f, '_engine_actor')

/** The field a new row is given, or undefined after saying why it is not. */
function newField(t: Table, w: string, path: string): FieldDef | undefined {
  const { v, rt } = t
  const found = tryResolve(v, w, rt, path, { placesOnly: true })
  if (found === undefined) return undefined
  const [first = '', name = ''] = path.split('.')
  const isInGroup = isGroupItem(v, rt, first) && !has(v.rts.get(rt)?.fields, first)
  const f = found.fdef
  if (f === null || path.split('.').length !== (isInGroup ? 2 : 1)) {
    err(v, w, 'new_row_linked_field', `'${path}' is not a field of the record itself`)
    return undefined
  }
  if (!isColumn(t, path, isInGroup ? groupField(v, rt, first, name)?.group : undefined)) {
    err(v, w, 'new_row_not_a_column', `'${path}' is not in the view's columns`)
    return undefined
  }
  const type = pyStr(get(f, 'type'))
  if (NOT_TYPED.includes(type) || isWrittenByEngine(path, f)) {
    err(v, w, 'new_row_not_typed', `'${path}' is not typed into a cell (${type})`)
    return undefined
  }
  return f
}

/** Each field a new row is given stands once in `new_row`. */
function checkOnce({ v }: Table, named: readonly (readonly [where: string, path: string])[]): void {
  named.forEach(([w, path], i) => {
    if (named.findIndex(([, other]) => other === path) !== i)
      err(v, w, 'new_row_twice', `'${path}' is named twice`)
  })
}

function checkCarried(t: Table, w: string, path: string): FieldDef | undefined {
  const f = newField(t, w, path)
  const def = recordTypeDef(t.v, t.rt)
  if (
    f !== undefined &&
    path === get(def, 'party_field') &&
    has(get(def, 'party_access'), 'shared')
  ) {
    const message = `'${path}' decides who else sees the record and is not carried to the next one`
    err(t.v, w, 'new_row_shares', message)
  }
  return f
}

/** What two fields have to agree on for one to be given the value of the other: what the one may say the other may. */
const SAME = ['type', 'options', 'to', 'unit', 'roles', 'min', 'max', 'decimals', 'pattern']

/** `from` is a field of the record that `link` points to, and `f` can be given its value as it is. */
function checkFrom({ v }: Table, w: string, link: FieldDef, f: FieldDef, entry: JsonValue): void {
  const [to, path, source] = [get(link, 'to'), get(entry, 'field'), get(entry, 'from')].map(pyStr)
  const given = get(v.rts.get(to ?? '')?.fields, source ?? '')
  if (given === undefined) {
    err(v, w, 'new_row_from_unknown', `'${String(source)}' is not a field of '${String(to)}'`)
    return
  }
  note(v, w, ['field', to ?? '', source ?? ''])
  if ([link, f, given].some((one) => truthy(get(one, 'many')))) {
    const message = `'${String(path)}' is given one value of one record, and one of the fields takes several`
    err(v, w, 'new_row_from_several', message)
    return
  }
  const differs = SAME.filter((name) => pyStr(get(f, name)) !== pyStr(get(given, name)))
  if (differs.length > 0) {
    const message = `'${String(path)}' cannot be given '${String(source)}' of '${String(to)}': not the same ${differs.join(', ')}`
    err(v, w, 'new_row_from_other_kind', message)
  }
}

export function checkNewRow(v: State, view: string, rt: string, def: JsonObject): void {
  const row: Maybe = get(def, 'new_row')
  if (row === undefined) return
  const w = `${view}.new_row`
  const t: Table = { v, rt, view: def }
  if (get(def, 'edit') !== 'inline' || truthy(get(def, 'where'))) {
    const message =
      "no row is added to this table: only to one with edit 'inline' and no filter of its own"
    err(v, w, 'new_row_not_added', message)
  }
  const named: (readonly [string, string])[] = []
  arr(get(row, 'carry')).forEach((entry, i) => {
    const at = `${w}.carry[${String(i)}]`
    const path = isString(entry) ? entry : pyStr(get(entry, 'field'))
    named.push([at, path])
    const f = checkCarried(t, at, path)
    if (isString(entry)) return
    if (f !== undefined && get(f, 'type') !== 'link')
      err(v, at, 'new_row_with_no_link', `'${path}' is not a link, so nothing is emptied with it`)
    for (const other of arr(get(obj(entry), 'with'))) {
      const otherPath = isString(other) ? other : pyStr(get(other, 'field'))
      named.push([`${at}.with`, otherPath])
      const given = checkCarried(t, `${at}.with`, otherPath)
      if (isString(other) || given === undefined || f === undefined) continue
      if (get(f, 'type') === 'link') checkFrom(t, `${at}.with`, f, given, other)
    }
  })
  const next = get(row, 'next')
  if (isString(next)) {
    named.push([`${w}.next`, next])
    const f = newField(t, `${w}.next`, next)
    if (f !== undefined && get(f, 'type') !== 'text')
      err(v, `${w}.next`, 'new_row_next_not_text', `'${next}' is not a text field`)
  }
  checkOnce(t, named)
}
