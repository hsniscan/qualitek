/** Sections of a form that come folded: 'folded' (port of tools/folded.py; decision 0023 §3). */
import { truthy } from '../json/py.ts'
import { arr, get, has, isString } from '../json/value.ts'
import type { JsonValue, Maybe } from '../json/value.ts'
import { quietResolve } from './resolve.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

export function checkFolded(v: State, w: string, rt: string, value: Maybe): void {
  const sections = arr(value)
  const folded = sections.flatMap((section, i) =>
    truthy(get(section, 'folded')) ? [{ section, where: `${w}.sections[${String(i)}]` }] : [],
  )
  for (const { section, where } of folded) {
    if (get(section, 'label') === undefined)
      err(v, where, 'folded_without_label', 'a folded section needs a label; its button says it')
    for (const name of requiredFields(v, rt, arr(get(section, 'fields'))))
      err(v, where, 'folded_required', `'${name}' is required and cannot be folded away`)
  }
  if (folded.length > 0 && folded.length === sections.length)
    err(v, `${w}.sections`, 'folded_all', 'every section is folded; one has to be open')
}

/** The required fields of the record itself among the columns; what is past a link is only read. */
function requiredFields(v: State, rt: string, columns: readonly JsonValue[]): readonly string[] {
  return columns.filter(isString).flatMap((column) => {
    if (column.startsWith('group:')) {
      const fields = v.groups.get(rt)?.get(column.split(':')[1] ?? '')?.fields ?? {}
      return Object.keys(fields).filter(
        (name) => has(fields, name) && truthy(get(fields[name], 'required')),
      )
    }
    const found = quietResolve(v, rt, column)
    return found?.owner === rt && truthy(get(found.fdef, 'required')) ? [column] : []
  })
}
