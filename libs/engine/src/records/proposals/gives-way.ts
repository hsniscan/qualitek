/**
 * When a request takes back what its own side waits for, although nobody named it (decision 0034 §7, 239 and 240). The
 * only place that says so, for the writer and for the comparison of a file.
 */
import type { JsonValue } from '@qualitek/definition'
import type { GivenValue } from '../model/settle.ts'
import { sameValue } from '../model/values.ts'
import { isWaiting } from './open.ts'
import type { PlaceOpen } from './open.ts'

interface Said {
  readonly values: readonly GivenValue[]
  readonly loads: boolean
  readonly open: ReadonlyMap<string, PlaceOpen>
}

const isSame = (a: JsonValue | null, b: JsonValue | null): boolean =>
  sameValue(a ?? undefined, b ?? undefined)

/** What a request says of a place where something waits. An empty cell of a file says nothing. */
function saidThere({ values, loads, open }: Said): readonly (GivenValue & { waits: PlaceOpen })[] {
  return values.flatMap((one) => {
    const isSilent = loads && one.value === null && one.isCleared !== true
    const waits = isSilent ? undefined : open.get(one.place)
    return waits === undefined ? [] : [{ ...one, waits }]
  })
}

/**
 * Places where something waits and the request says what stands there. What it does not speak of goes on waiting, were it
 * decided together with what it says. `mayAsk`: whether the person may write or ask for a value of the field.
 */
export const givesWay = (said: Said, mayAsk: (path: string) => boolean): ReadonlySet<string> =>
  new Set(
    saidThere(said)
      .filter(({ path, value, stands }) => isSame(value, stands) && mayAsk(path))
      .map(({ place }) => place),
  )

/** Places where the request brings another value than the one that waits: that one goes, written or asked for. */
export const replacedBy = (said: Said, mayAsk: (path: string) => boolean): ReadonlySet<string> =>
  new Set(
    saidThere(said)
      .filter(
        ({ path, value, stands, waits }) =>
          !isSame(value, stands) && !isWaiting(waits, { before: stands, value }) && mayAsk(path),
      )
      .map(({ place }) => place),
  )
