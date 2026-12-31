/**
 * What uploading an Excel file asks of the definition (decision 0034 §4, §5, §7; port of tools/uploads.py): a rollup
 * whose value can be uploaded (`importable`), who changes a value that is there (`replace_by`), the links whose unknown
 * numbers are opened as records (`open`) and the link whose number is used for one of the key (`stand_in`).
 */
import { pyStr, truthy } from '../json/py.ts'
import { arr, entries, get, has, isString, obj } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { checkRoleList } from './conditions.ts'
import { valueDef } from './rollups.ts'
import { err, note } from './state.ts'
import type { State } from './state.ts'

/** A running number is read as text: another program gave the one that is uploaded. */
const UPLOADED = ['text', 'long_text', 'number', 'date', 'choice', 'sequence']

export function checkImportable(v: State, where: string, rt: string, f: JsonObject): void {
  if (!has(f, 'importable')) return
  if (get(f, 'aggregate') !== 'latest') {
    const message = "'importable' is only for a rollup with aggregate 'latest'"
    err(v, where, 'importable_not_latest', message)
  } else {
    const kind = pyStr(get(valueDef(v, rt, f) ?? undefined, 'type'))
    if (!UPLOADED.includes(kind)) {
      const message = `a value of type ${kind} cannot be uploaded; only ${UPLOADED.join(', ')} can`
      err(v, where, 'importable_type', message)
    }
  }
  if (!truthy(get(f, 'editable_by'))) {
    const message = "'importable' needs 'editable_by': who may upload the value"
    err(v, where, 'importable_without_role', message)
  }
}

/** `inner`: the field is a table column or an extra field of a link. */
export function checkReplaceBy(v: State, where: string, f: JsonObject, inner: boolean): void {
  if (!has(f, 'replace_by')) return
  checkRoleList(v, `${where}.replace_by`, get(f, 'replace_by'))
  if (inner) {
    const message = "'replace_by' is not for a field inside a table or a link's 'through'"
    err(v, where, 'replace_by_nested', message)
  }
  if (has(f, 'importable')) {
    const message =
      "'replace_by' and 'importable' exclude each other: 'editable_by' says who changes an uploaded value"
    err(v, where, 'replace_by_importable', message)
  }
}

/** The record type a link field of the record itself points to. */
function linkTarget(v: State, rt: string, name: string): string | undefined {
  const fields = v.rts.get(rt)?.fields ?? {}
  const f = Object.hasOwn(fields, name) ? fields[name] : undefined
  return get(f, 'type') === 'link' ? pyStr(get(f, 'to')) : undefined
}

/** Of these record types the ones linked to another of them; a link to its own type says nothing of the order. */
const waiting = (v: State, types: readonly string[]): readonly string[] =>
  types.filter((one) =>
    Object.keys(v.rts.get(one)?.fields ?? {}).some((name) => {
      const to = linkTarget(v, one, name)
      return to !== undefined && to !== one && types.includes(to)
    }),
  )

export function checkOpened(v: State, w: string, rt: string, im: JsonValue): void {
  const at = `${w}.open`
  const mapped = Object.values(obj(get(im, 'columns'))).map((path) => pyStr(path).split('[')[0])
  let left: readonly string[] = []
  for (const name of arr(get(im, 'open')).map(pyStr)) {
    const to = linkTarget(v, rt, name)
    if (to === undefined) {
      err(v, at, 'open_not_link', `'${name}' is not a link of '${rt}'`)
      continue
    }
    note(v, at, ['field', rt, name])
    if (!mapped.includes(name))
      err(v, at, 'open_not_mapped', `'${name}' is not mapped from any column`)
    if (to === rt) {
      const message = `'${name}' opens records of '${rt}' itself, which are the rows of the file`
      err(v, at, 'open_itself', message)
    } else if (v.rts.has(to) && !left.includes(to)) {
      left = [...left, to]
    }
  }
  // a record is opened after those it is linked to
  for (let next = waiting(v, left); next.length < left.length; next = waiting(v, left)) left = next
  if (left.length > 0) {
    const message = `no order to open them in, they are linked in a circle: ${left.join(', ')}`
    err(v, at, 'open_cycle', message)
  }
}

export function checkStandIn(v: State, w: string, rt: string, im: JsonValue): void {
  const at = `${w}.stand_in`
  const typeOf = (id: string): JsonValue | undefined => get(get(v.d, 'record_types'), id)
  for (const [held, value] of entries(get(im, 'stand_in'))) {
    const targets = [held, pyStr(value)].map((name) => ({ name, to: linkTarget(v, rt, name) }))
    for (const { name, to } of targets) {
      if (to === undefined) err(v, at, 'stand_in_not_link', `'${name}' is not a link of '${rt}'`)
      else note(v, at, ['field', rt, name])
    }
    if (targets.some(({ to }) => to === undefined)) continue
    if (held === pyStr(value)) err(v, at, 'stand_in_itself', `'${held}' cannot stand in for itself`)
    if (!arr(get(typeOf(rt), 'key')).includes(held))
      err(v, at, 'stand_in_not_in_key', `'${held}' is not in the key of '${rt}'`)
    if (!arr(get(im, 'open')).includes(held)) {
      const message = `'${held}' is not in 'open': a record is opened for the number that stands in`
      err(v, at, 'stand_in_not_opened', message)
    }
    for (const { name, to = '' } of targets) {
      const [first, ...more] = arr(get(typeOf(to), 'key'))
      const number = isString(first) ? get(get(typeOf(to), 'fields'), first) : undefined
      if (v.rts.has(to) && (more.length > 0 || get(number, 'type') !== 'text')) {
        const message = `the number of '${to}' ('${name}') is not one text field`
        err(v, at, 'stand_in_number', message)
      }
    }
  }
}
