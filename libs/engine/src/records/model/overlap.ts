/**
 * Whether two rows of a table that rules look records up in can fit one and the same record (decision 0023 §2). Which
 * fields are compared, and how, is 'match' of the rule; what a record or a rule is about is not known here.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get, isArray, jsonEqual } from '@qualitek/definition/json'

/** One criterion, by the fields of the row. The ends of a range belong to it. */
export type Criterion =
  | { readonly same: string }
  | { readonly in: string }
  | { readonly from?: string; readonly to?: string }

/** How the rows of a table are looked up by one rule. */
export interface LookupMatch {
  readonly match: readonly Criterion[]
  /** Of several rows that fit, the highest value counts, for each value by itself. */
  readonly highest: boolean
}

type Maybe = JsonValue | undefined

/** An empty criterion fits every record. */
const isEmpty = (value: Maybe): value is null | undefined =>
  value === undefined || value === null || value === '' || (isArray(value) && value.length === 0)

/** Numbers, or days and times as they are stored: both stand in their own order. */
function isAfter(a: Maybe, b: Maybe): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a > b
  return typeof a === 'string' && typeof b === 'string' && a > b
}

function meets(criterion: Criterion, one: JsonObject, other: JsonObject): boolean {
  if ('same' in criterion) {
    const [a, b] = [get(one, criterion.same), get(other, criterion.same)]
    return isEmpty(a) || isEmpty(b) || jsonEqual(a, b)
  }
  if ('in' in criterion) {
    const [a, b] = [get(one, criterion.in), get(other, criterion.in)]
    return isEmpty(a) || isEmpty(b) || arr(a).some((value) => arr(b).includes(value))
  }
  const { from = '', to = '' } = criterion
  const [starts, ends] = [
    [get(one, from), get(other, from)],
    [get(one, to), get(other, to)],
  ]
  // every start comes before every end, also those of one row: ends the wrong way round fit nothing
  return starts.every(
    (start) => isEmpty(start) || ends.every((end) => isEmpty(end) || !isAfter(start, end)),
  )
}

/** Not that there is such a record: that there could be one. */
export const canFitOne = ({ match }: LookupMatch, one: JsonObject, other: JsonObject): boolean =>
  match.every((criterion) => meets(criterion, one, other))
