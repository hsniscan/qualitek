/**
 * What may be marked on the records of a type, for one person (decision 0034 §4a, §4c): the page names a mark by this,
 * and offers the two filters of it. A rule that asks a field the person does not see is not told, nor that there is one.
 */
import type { Doubt } from '../records/model/types.ts'
import type { Label } from './column-names.ts'
import type { RecordGrant } from './grant.ts'
import { isShown } from './query.ts'
import type { Access } from './types.ts'

export interface Marks {
  /** Files are uploaded into the records: a text that does not fit its field may stand on them. */
  readonly texts?: true
  /** What each rule says of a doubtful value, by its id; an empty one is that of `AHEAD`. Left out: there is none. */
  readonly doubts?: Readonly<Record<string, Label>>
}

export function marksOf(
  access: Access,
  grant: RecordGrant<'read'>,
  doubts: readonly Doubt[] = [],
): Marks {
  const told = doubts.filter(({ asks }) => asks.every(({ path }) => isShown(access, grant, path)))
  const sees = (path: string): boolean => isShown(access, grant, path)
  // as an entry is told (view-imports.ts): one whose rows are found by what is closed is as one that is not there; of a
  // second import (view-then.ts) so is one whose link is closed. Nothing of the first type is told, so it is not asked.
  const isUploaded = [...access.compiled.tables.values()].some(
    ({ recordType, imports }) =>
      (recordType === grant.type && imports.entries.some(({ match }) => match.every(sees))) ||
      imports.thens.some(
        (then) => then?.type === grant.type && [then.link.path, ...then.entry.match].every(sees),
      ),
  )
  return {
    ...(isUploaded ? { texts: true } : {}),
    ...(told.length === 0
      ? {}
      : { doubts: Object.fromEntries(told.map(({ rule, message }) => [rule, message])) }),
  }
}
