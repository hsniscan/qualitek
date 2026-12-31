/**
 * A place of a link ("Root, Welder 1") is written by its number, and somebody may give the number another name while a
 * value is on its way (decision 0031, 6b-5). Whether it is still the place that was typed into is said here alone: the
 * page asks before it sends, and the server under the definition it writes with.
 */
import { isObject } from '@qualitek/definition/json'

/** What a place is called, by language, group and name in one line (`placeNames`). */
export type PlaceText = Readonly<Record<string, string>>

/** More than a definition has languages. */
const LANGUAGES = 20

export const isPlaceText = (raw: unknown): raw is PlaceText =>
  isObject(raw) &&
  Object.keys(raw).length <= LANGUAGES &&
  Object.values(raw).every((text) => typeof text === 'string')

/** In no language alike: whoever changes theirs is not to be asked. Nothing in common: nobody can say. */
export function isRenamed(then: PlaceText, now: PlaceText): boolean {
  const both = Object.keys(then).filter((one) => Object.hasOwn(now, one))
  return both.length === 0 || both.some((one) => then[one] !== now[one])
}
