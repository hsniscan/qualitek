/**
 * When a request takes back what its own side waits for, although nobody named it (decision 0034 §7). The only place
 * that says so, for the writer and for the comparison of a file: with nothing in this set, what waits stays until another
 * value is asked for at the same place.
 */
import type { JsonValue } from '@qualitek/definition'
import { decidedWith } from '../../access/replace.ts'
import type { Access } from '../../access/types.ts'
import { sameValue } from '../model/values.ts'
import type { FatesAsked } from './split.ts'

/**
 * Places where something waits and the request says what stands there. Of a file also the rest of what is decided
 * together, as soon as the file says anything there that is not what waits: a yes to all of it would write values that
 * stand beside each other in no file. An empty cell of a file says nothing. `mayAsk`: whether the person may write or ask
 * for a value of the field.
 */
export function givesWay(
  { compiled }: Access,
  { type, values, loads, open }: Pick<FatesAsked, 'type' | 'values' | 'loads' | 'open'>,
  mayAsk: (path: string) => boolean,
): ReadonlySet<string> {
  if (open.size === 0) return new Set()
  const said = new Map(
    values.filter(({ value }) => !(loads && value === null)).map((one) => [one.place, one]),
  )
  const isSame = (a: JsonValue | null, b: JsonValue | null): boolean =>
    sameValue(a ?? undefined, b ?? undefined)
  // only plain fields are decided together: of these the place is the path
  const isAnother = (path: string): boolean => {
    const one = said.get(path)
    const waits = open.get(path)
    return one !== undefined && !isSame(one.value, waits === undefined ? one.stands : waits.value)
  }
  return new Set(
    [...open.keys()].filter((place) => {
      const one = said.get(place)
      if (one !== undefined) return isSame(one.value, one.stands) && mayAsk(one.path)
      const group = decidedWith(compiled, type, place)
      return loads && group.length > 1 && group.some(isAnother) && mayAsk(place)
    }),
  )
}
