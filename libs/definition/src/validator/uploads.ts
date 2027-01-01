/**
 * What uploading an Excel file asks of the definition (decision 0034 §4 to §7; port of tools/uploads.py): a rollup
 * whose value can be uploaded (`importable`), who changes a value that is there (`replace_by`), those of
 * them that wait for a yes together (`decided_together`), the links whose unknown numbers are opened as records (`open`) and the link whose number is used for one of the key (`stand_in`), and the
 * import that reads the same rows again for records linked to those of the first (`then`).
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
/** One plain value: a link, a person and a company are ids, which whoever approves may not be able to read. */
const WAITING = ['text', 'long_text', 'number', 'range', 'date', 'datetime', 'boolean', 'choice']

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

const replacers = (f: JsonObject): ReadonlySet<string> =>
  new Set(arr(get(f, 'replace_by')).map(pyStr))

function sameRoles(one: JsonObject, other: JsonObject): boolean {
  const [a, b] = [replacers(one), replacers(other)]
  return a.size === b.size && [...a].every((role) => b.has(role))
}

export function checkDecidedTogether(v: State, w: string, rt: string, r: JsonObject): void {
  const seen = new Set<string>()
  for (const [i, group] of arr(get(r, 'decided_together')).entries()) {
    const at = `${w}.decided_together[${String(i)}]`
    let first: readonly [string, JsonObject] | undefined
    for (const name of arr(group).map(pyStr)) {
      if (seen.has(name)) err(v, at, 'decided_twice', `'${name}' is in more than one group`)
      seen.add(name)
      const f = get(get(r, 'fields'), name)
      if (f === undefined) {
        err(v, at, 'decided_unknown_field', `'${name}' is not a field of '${rt}'`)
        continue
      }
      note(v, at, ['field', rt, name])
      const type = pyStr(get(f, 'type'))
      const field = obj(f)
      if (!WAITING.includes(type)) {
        const message = `a value of '${name}' never waits for an approval (${type}); only ${WAITING.join(', ')} fields do`
        err(v, at, 'decided_field_kind', message)
      } else if (!has(field, 'replace_by')) {
        const message = `'${name}' needs 'replace_by': who approves its value`
        err(v, at, 'decided_without_roles', message)
      } else if (first === undefined) {
        first = [name, field]
      } else if (!sameRoles(field, first[1])) {
        const message = `'${name}' and '${first[0]}' name other roles in 'replace_by'`
        err(v, at, 'decided_other_roles', message)
      }
    }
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

/** What an import that only follows another cannot have: the chain has one link. */
const NOT_IN_SECOND = ['then', 'open', 'stand_in', 'submit_step']

export function checkThen(v: State, w: string, iid: string, im: JsonValue): void {
  if (!has(im, 'then')) return
  const at = `${w}.then`
  const named = pyStr(get(get(im, 'then'), 'import'))
  const link = pyStr(get(get(im, 'then'), 'link'))
  const imports = obj(get(v.d, 'imports'))
  const second = has(imports, named) ? imports[named] : undefined
  if (second === undefined) {
    err(v, at, 'then_unknown', `unknown import '${named}'`)
    return
  }
  note(v, at, ['imp', named])
  const [rt, to] = [pyStr(get(im, 'record_type')), pyStr(get(second, 'record_type'))]
  const target = v.rts.get(to)
  // said of the second import itself
  if (target === undefined) return
  if (to === rt) {
    err(v, at, 'then_itself', `'${named}' is for records of '${rt}' too`)
    return
  }
  for (const [one, entry] of [
    [iid, im],
    [named, second],
  ] as const)
    if (get(entry, 'mode') !== 'upsert') err(v, at, 'then_mode', `'${one}' is not an upsert`)
  for (const word of NOT_IN_SECOND)
    if (has(second, word)) err(v, at, 'then_more', `'${named}' has '${word}'`)
  if (linkTarget(v, to, link) !== rt || truthy(get(target.fields[link], 'many'))) {
    err(v, at, 'then_link', `'${link}' is not a link of '${to}' to one '${rt}'`)
    return
  }
  note(v, at, ['field', to, link])
  if (arr(get(get(get(v.d, 'record_types'), to), 'key')).includes(link))
    err(v, at, 'then_link_in_key', `'${link}' is in the key of '${to}'`)
  const mapped = Object.values(obj(get(second, 'columns'))).map((path) => pyStr(path).split('[')[0])
  if (mapped.includes(link))
    err(v, at, 'then_link_mapped', `'${link}' is mapped from a column of '${named}' too`)
}
