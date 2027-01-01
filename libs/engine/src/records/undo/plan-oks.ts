/**
 * Approvals of doubtful values when an operation is undone (decision 0034 §4c). What comes back is the copy that stood
 * there before; whether it counts is asked of the record whenever it is read, as of any other. One that somebody has
 * written over since stays, and is told at the field the mark stands in.
 */
import type { JsonObject } from '@qualitek/definition'
import { okAt, withOk } from '../model/approvals.ts'
import type { ApprovalChange } from '../model/change-path.ts'
import type { Doubt } from '../model/types.ts'
import { sameValue } from '../model/values.ts'
import type { Change } from './changes.ts'
import { skip } from './skipped.ts'
import type { Skip } from './skipped.ts'

export const isOfApproval = (change: Change): change is Change<ApprovalChange> =>
  change.place.at === 'ok'

/** `data` with the approvals as they were. */
export function planOks(
  doubts: readonly Doubt[],
  data: JsonObject,
  all: readonly Change[],
): { readonly after: JsonObject; readonly skipped: readonly Skip[] } {
  const skipped: Skip[] = []
  const after = all.filter(isOfApproval).reduce((now, { place: { key }, old, now: left }) => {
    const doubt = doubts.find((one) => one.key === key)
    const [marked] = doubt?.asks.filter(({ path }) => doubt.paths.includes(path)) ?? []
    if (marked === undefined) skipped.push({ code: 'field_gone', place: null })
    else if (sameValue(okAt(data, key), left)) return withOk(now, key, old)
    else skipped.push(skip('changed', marked.field.path, marked.item))
    return now
  }, data)
  return { after, skipped }
}
