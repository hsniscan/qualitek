/**
 * Whether the person may undo an operation (decision 0019 §6, "Yetki koşulları"): asked of every record of it, and one
 * "no" is a "no" to all. What the engine wrote is not asked and goes back with the rest; where rules alone have written
 * into a record, whoever may put the rules to it may undo that (decision 0030 §6). A record that was deleted since
 * is asked as if it were there: that it is not is no question of rights.
 */
import type { Changes } from '../../access/changes.ts'
import { mayUndoFills } from '../../access/fill-rights.ts'
import type { UndoRow } from '../../access/write-rows.ts'
import {
  checkEndAssignment,
  checkRecordAction,
  checkTakeBack,
  checkUpdate,
} from '../../access/write.ts'
import { fieldAtPlace } from '../model/place-field.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { Change, Undone } from './changes.ts'
import type { Members } from './members.ts'
import { isValueChange } from './plan-fields.ts'
import { writingFills } from './plan-fills.ts'

export interface RightsAsked {
  readonly writer: Pick<RecordWriter, 'access' | 'models' | 'userId'>
  /** Who did it. */
  readonly actorId: string
  readonly records: readonly Undone[]
  /** Those the person sees, or would if they were not deleted. */
  readonly rows: ReadonlyMap<string, UndoRow<{ readonly id: string }>>
  readonly members: Members
}

/** Whether the person may put this record into the bin, or take it out. */
export function mayDelete(
  { access }: Pick<RecordWriter, 'access'>,
  type: string,
  { targets }: UndoRow<unknown>,
): boolean {
  return targets.delete !== null && checkRecordAction(access, type, 'delete', targets.delete).ok
}

export function mayUndo(asked: RightsAsked): { readonly untouched: ReadonlySet<string> } | null {
  const { writer, actorId, records, rows, members } = asked
  const { access, models, userId } = writer
  const untouched = new Set<string>()

  /**
   * What the operation wrote. Of a field the definition has no more, or one that only the engine writes by now, nothing
   * goes back, so nobody needs a right to it.
   */
  const written = ({ type, asked: all }: Undone): readonly Change[] =>
    all.filter(({ place }) => {
      const field = fieldAtPlace(models.types.get(type), place)
      return field !== undefined && field.type !== 'closed'
    })
  const seesTarget = ({ place }: Change): boolean => {
    if (!('linkId' in place)) return true
    const target = members.links.get(place.linkId)?.target ?? ''
    return members.targets.get(target)?.isSeen === true
  }
  const mayChange = (record: Undone, { targets }: UndoRow<unknown>): boolean => {
    if (targets.update === null) return false
    const all = written(record)
    // the party it would belong to again is asked as well: that is the value of its field
    const changes: Changes = Object.fromEntries(all.map(({ path, old }) => [path, old]))
    return checkUpdate(access, record.type, targets.update, changes).ok && all.every(seesTarget)
  }
  const tables = new Map<string, boolean>()
  const mayPutRules = (table: string): boolean => {
    const may = tables.get(table) ?? mayUndoFills(access, models, table)
    tables.set(table, may)
    return may
  }
  /** Of a record no person wrote into; nobody undoes what no rule of today would write. */
  const mayUnfill = ({ type, changes }: Undone): boolean => {
    const fills = writingFills(models.fills.get(type) ?? [], changes.filter(isValueChange))
    return fills.length > 0 && fills.every(({ table }) => mayPutRules(table))
  }
  const isByRules = ({ kind, isChanged, asked: by }: Undone): boolean =>
    kind === 'changed' && isChanged && by.length === 0
  const mayGive = ({ type }: Undone, { targets }: UndoRow<unknown>): boolean => {
    const grant = access.record(type, 'assign')
    return (
      grant !== null &&
      targets.assign !== null &&
      checkEndAssignment(access, grant, targets.assign).ok
    )
  }
  const may = (record: Undone): boolean => {
    const { id, type, kind, isChanged, work } = record
    const row = rows.get(id)
    if (row === undefined) return false
    if (kind === 'opened') {
      if (mayDelete(writer, type, row)) return true
      // whoever opened it may take it back as long as it is as they left it
      untouched.add(id)
      const { opening } = row
      return actorId === userId && opening !== null && checkTakeBack(access, type, opening).ok
    }
    return (
      (kind === 'changed' || mayDelete(writer, type, row)) &&
      (kind === 'deleted' || kind === 'restored' || !isChanged || mayChange(record, row)) &&
      (!isByRules(record) || mayUnfill(record)) &&
      (work.length === 0 || mayGive(record, row))
    )
  }
  return records.every(may) ? { untouched } : null
}
