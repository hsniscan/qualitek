/** Which parts a module may name (decision 0002): its own, and those of the modules it requires. */
import { arr, get } from '../json/value.ts'
import type { JsonValue, Maybe } from '../json/value.ts'

/** `to`: the module of the part that is named; one without a module is anybody's. */
export function moduleMayName(definition: JsonValue, from: string, to: Maybe): boolean {
  if (to === undefined || to === null || to === from) return true
  return arr(get(get(get(definition, 'modules'), from), 'requires')).includes(to)
}
