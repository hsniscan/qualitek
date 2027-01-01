/**
 * Undoing an operation on records (decision 0019 §6): a new operation of its own, with its own history, which can be
 * undone as well. First the rights, asked of every record; then what was changed since stays as it is and is told; the
 * rest goes through the writer like any other write.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { findOperation, MOST_UNDONE } from '../../access/operation-list.ts'
import { inProject } from '../../access/sql-parts.ts'
import { mayReplace } from '../../access/replace.ts'
import type { PeopleLevel } from '../../access/types.ts'
import { readLinkedBy } from '../read/linkers.ts'
import { openOperation } from '../write/operation.ts'
import type { OpenedOperation } from '../write/operation.ts'
import { preparedToUndo } from '../write/prepare.ts'
import { claimRequest } from '../write/request.ts'
import { restarting } from '../write/restart.ts'
import { clockIn } from '../write/write-records.ts'
import { writeRows } from '../write/write-rows.ts'
import type { RecordWriter } from '../write/writer.ts'
import { isTextChange, rolePathOf, writeChange } from '../model/change-path.ts'
import type { Clock } from '../model/clock.ts'
import { changesOfOperation } from './changes.ts'
import type { Change, PartOfOperation, Undone } from './changes.ts'
import { readMembers } from './members.ts'
import { onlyPlace } from './plan-links.ts'
import { planRecords } from './plan-records.ts'
import { planWork } from './plan-work.ts'
import { readFills } from './read-fills.ts'
import { mayUndo } from './rights.ts'
import { changedSince, laterParts, lastMoves, linkersOf, movedOn, writtenSince } from './since.ts'
import { skip, wholeRecord } from './skipped.ts'
import type { Skip, SkipCode, SkipPlace } from './skipped.ts'
import { lockAndRead, readRows } from './world.ts'
import type { World } from './world.ts'

export interface UndoAsked {
  readonly operationId: string
  /** Made by the client, once for a request and all its repetitions. */
  readonly requestId: string
  /** On whose behalf the client sends it. */
  readonly person: string
  /** The answer of app_project_people_level: who is told that the operation was one on people. */
  readonly people: PeopleLevel
}

/** What of a record stays as it is, by why; of the fields those the person sees. */
export interface SkippedRecord {
  readonly type: string
  readonly id: string
  readonly code: SkipCode
  /**
   * Nothing of the record was undone, whatever `fields` names: those are the reason then. False: only the fields stay,
   * or without any the work that was given, or a field there is no more.
   */
  readonly whole: boolean
  readonly fields: readonly SkipPlace[]
}

export type Undid =
  /** Of the whole request; nothing was written. */
  | {
      readonly outcome:
        | 'person_changed'
        | 'time_zone_unknown'
        /** The id of the request belongs to one that did something else. */
        | 'request_taken'
        /** There is none, or the person is told of none of its changes. */
        | 'not_found'
        | 'forbidden'
        /** They opened it and may not delete it, and one that they see points to it. */
        | 'record_linked'
        /** On people or on the definition, or on more records than may be written at once. */
        | 'not_revertible'
        | 'already_reverted'
    }
  | {
      readonly outcome: 'reverted'
      /** Null: everything stays as it is, and the operation can still be undone. */
      readonly operationId: string | null
      readonly records: number
      readonly skipped: readonly SkippedRecord[]
    }
  /** The request came before; what stayed as it was is no longer known. */
  | { readonly outcome: 'replayed'; readonly operationId: string; readonly records: number }

type Answer = Exclude<Undid, { readonly outcome: 'replayed' }>

/**
 * Takes the operation until the transaction ends, before any record: whoever goes on with an import begins with it as
 * well. False: somebody has undone it.
 */
async function takeOperation(tx: ScopedDb, { at }: RecordWriter, id: string): Promise<boolean> {
  await sql`
    select 1 from operation o where o.id = ${id}::uuid and ${inProject('o', at)} for no key update nowait`.execute(
    tx,
  )
  // asked after the lock: who undid it held the row until then
  const undone = await sql`
    select 1 from operation u where u.reverts_operation_id = ${id}::uuid and ${inProject('u', at)}`.execute(
    tx,
  )
  return undone.rows.length === 0
}

/** What is undone: an operation as a whole, or what one part of an upload has written (decision 0034 §2). */
export interface ToUndo {
  readonly operationId: string
  readonly actorId: string
  /** Null: all of it. */
  readonly part: PartOfOperation | null
  /** The operation, and of an upload what has undone parts of it. */
  readonly own: readonly string[]
  /** Of an upload the other ones, and texts linked at once, that are undone, with what has undone them (since.ts). */
  readonly undone: readonly string[]
}

interface Staying {
  /** Those that stay whatever becomes of the others: gone, moved on, or not to be written by this definition. */
  readonly why: ReadonlyMap<string, readonly Skip[]>
  /** Somebody else has worked on them since. */
  readonly byOthers: ReadonlySet<string>
}

async function stayingFrom(
  tx: ScopedDb,
  writer: RecordWriter,
  { operationId, own, undone, part }: ToUndo,
  { records, world }: { readonly records: readonly Undone[]; readonly world: World },
): Promise<Staying> {
  const leaving = records.filter(({ kind }) => kind === 'opened' || kind === 'restored')
  const moved = records.filter(({ kind }) => kind === 'deleted' || kind === 'restored')
  const last = await lastMoves(
    tx,
    writer,
    moved.map(({ id }) => id),
  )
  const since = await changedSince(tx, writer, { own, undone, records: leaving })
  // the undoing of an upload is not undone: what the person did by hand since is lost for good with the record
  const touched = part === null ? since.byOthers : since.byAnybody
  const further = await movedOn(tx, writer, leaving)
  const codeOf = ({ id, type, kind }: Undone): SkipCode | null => {
    const row = world.rows.get(id)
    if (row === undefined) throw new Error('undo: a record that was not asked for')
    if (kind === 'both') return 'changed'
    // its values are the same, but it was brought back and thrown away again since
    if (kind !== 'opened' && kind !== 'changed' && last.get(id) !== operationId) return 'changed'
    if (kind !== 'deleted' && row.deleted) return row.inBin ? 'record_deleted' : 'not_found'
    if (touched.has(id) || further.has(id)) return 'changed'
    if (writer.models.types.get(type)?.ready !== true) return 'type_not_ready'
    return world.tooMany.has(id) ? 'too_many_dependents' : null
  }
  const why = new Map(
    records.flatMap((one) => {
      const code = codeOf(one)
      return code === null ? [] : [[one.id, wholeRecord(code)] as const]
    }),
  )
  return { why, byOthers: new Set([...since.byOthers, ...further]) }
}

/** Whether a value the operation put there is one the person may not replace. */
const isClosed = (
  access: RecordWriter['access'],
  type: string,
  { now, path, place }: Change,
): boolean => now !== null && !isTextChange(place) && !mayReplace(access, type, path)

/**
 * The changes nobody has written over since, and the places somebody has: those stay. Asked of all of an upload; of any
 * other operation only where somebody takes back their own value and may not replace one that stands there: it is theirs
 * until another operation writes there, whatever value that leaves (decision 0034 §7). An upload that is undone is such
 * an operation too, and is no other reason to stay.
 */
async function untilNow(
  tx: ScopedDb,
  writer: RecordWriter,
  { own, undone, part, actorId }: ToUndo,
  records: readonly Undone[],
): Promise<{
  readonly records: readonly Undone[]
  readonly over: ReadonlyMap<string, readonly Skip[]>
}> {
  const { access, userId } = writer
  const isAsked =
    ({ type }: Undone) =>
    (change: Change): boolean =>
      part !== null || isClosed(access, type, change)
  // of somebody else's operation the rights have asked it already, for all of it (rights.ts)
  const changed =
    part === null && actorId !== userId
      ? []
      : records.filter((one) => one.kind === 'changed' && one.changes.some(isAsked(one)))
  if (changed.length === 0) return { records, over: new Map() }
  const since = await writtenSince(tx, writer, { own, undone, records: changed })
  const isOver = ({ id, type }: Undone, change: Change): boolean => {
    const by = since(id, change)
    return by === 'changed' || (by === 'undone' && isClosed(access, type, change))
  }
  const over = new Map<string, readonly Skip[]>()
  const left = records.map((record): Undone => {
    if (record.kind !== 'changed') return record
    const gone = record.changes.filter(isAsked(record)).filter((one) => isOver(record, one))
    if (gone.length === 0) return record
    over.set(
      record.id,
      gone.map(({ path, place }) => skip('changed', rolePathOf({ path }), writeChange(place).item)),
    )
    // the link that stood there before goes with the one somebody took out: else it would come back to an emptied place
    const model = writer.models.types.get(record.type)
    const places = new Set(gone.flatMap((change) => onlyPlace(model, change) ?? []))
    const isStaying = (change: Change): boolean =>
      gone.includes(change) || places.has(onlyPlace(model, change) ?? '')
    return { ...record, changes: record.changes.filter((change) => !isStaying(change)) }
  })
  return { records: left, over }
}

/** That another record points to one is said only to who sees such a record. */
async function withoutHiddenLinks(
  tx: ScopedDb,
  writer: RecordWriter,
  skipped: ReadonlyMap<string, readonly Skip[]>,
): Promise<ReadonlyMap<string, readonly Skip[]>> {
  const told = new Map(skipped)
  for (const [id, all] of skipped) {
    if (!all.some(({ code }) => code === 'linked')) continue
    const { records } = await readLinkedBy(tx, writer, id)
    if (records.length > 0) continue
    told.set(
      id,
      all.map((one) => (one.code === 'linked' ? { ...one, code: 'changed' } : one)),
    )
  }
  return told
}

const TOUCHED: readonly SkipCode[] = ['changed', 'linked']

/**
 * Why nobody but who may delete undoes it: said only of one record, and only what the person sees anyway. What was
 * opened in the same operation is in nobody's way: to name it would say that there is another one.
 */
async function refusedAs(
  tx: ScopedDb,
  writer: RecordWriter,
  touched: readonly (readonly [string, SkipCode])[],
  own: ReadonlySet<string>,
): Promise<Answer> {
  const [[id, code] = [null, null], ...more] = touched
  if (id === null || code !== 'linked' || more.length > 0) return { outcome: 'forbidden' }
  const { records } = await readLinkedBy(tx, writer, id)
  return { outcome: records.some((one) => !own.has(one.id)) ? 'record_linked' : 'forbidden' }
}

/** What the person is told of it: each reason once, and no field they do not see. */
function told(
  { id, type }: Undone,
  skipped: readonly Skip[],
  sees: (path: string) => boolean,
): readonly SkippedRecord[] {
  return [...Map.groupBy(skipped, ({ code }) => code)].flatMap(([code, all]) => {
    const places = all.flatMap(({ place }) => place ?? [])
    // a value and the text it took the place of are one place
    const byName = new Map(places.map((place) => [`${place.path} ${place.item ?? ''}`, place]))
    const fields = [...byName.values()].filter(({ path }) => sees(path))
    // only fields that are closed to the person, which the engine had written: that there is one is not told
    const isHidden = places.length === all.length && fields.length === 0
    const whole = all.some((one) => one.whole === true)
    return isHidden ? [] : [{ type, id, code, whole, fields }]
  })
}

/** Undoes what is asked for in the operation `open` gives; it is asked for only when there is something to write. */
export async function undoChanges(
  tx: ScopedDb,
  writer: RecordWriter,
  what: ToUndo,
  { clock, open }: { readonly clock: Clock; readonly open: () => Promise<OpenedOperation> },
): Promise<Answer> {
  const { operationId, actorId, part, own } = what
  const records = await changesOfOperation(tx, writer, operationId, part)
  // before anything is locked: for a record the person may not touch nobody is kept waiting
  const members = await readMembers(tx, writer, records)
  const asked = { writer, actorId, records }
  const seen = await readRows(tx, writer, records)
  if (mayUndo({ ...asked, rows: seen, members }) === null) return { outcome: 'forbidden' }
  const world = await lockAndRead(tx, writer, records, members)
  const rights = mayUndo({ ...asked, rows: world.rows, members: world.members })
  if (rights === null) return { outcome: 'forbidden' }

  const { why: staying, byOthers } = await stayingFrom(tx, writer, what, { records, world })
  if (part !== null && [...rights.untouched].some((id) => byOthers.has(id)))
    return { outcome: 'forbidden' }
  const { records: left, over } = await untilNow(tx, writer, what, records)
  const leaving = left.filter(({ id, kind }) => {
    return (kind === 'opened' || kind === 'restored') && !staying.has(id)
  })
  const changed = left.filter(({ id, kind }) => kind === 'changed' && !staying.has(id))
  const planned = await planRecords(tx, {
    ...{ writer, clock, records: left, world, staying },
    later: await laterParts(tx, writer, { own, records: changed }),
    fills: await readFills(tx, writer, {
      ...{ operationId, records: changed, dataOf: (id) => world.rows.get(id)?.row.data },
    }),
    linkers: await linkersOf(
      ...([tx, writer, leaving.map(({ id }) => id), new Set(changed.map(({ id }) => id))] as const),
    ),
  })
  // whoever opened a record and may not delete it takes back what nobody has touched, or nothing at all; of an upload
  // the others have been asked for above, and what the person has worked on themselves stays
  const touched = [...rights.untouched].flatMap((id) => {
    const why = planned.skipped.get(id)?.find(({ code }) => TOUCHED.includes(code))
    return why === undefined ? [] : [[id, why.code] as const]
  })
  if (part === null && touched.length > 0)
    return refusedAs(tx, writer, touched, new Set(records.map(({ id }) => id)))

  const isGone = ({ id }: Undone): boolean => world.rows.get(id)?.deleted === true
  // of a record that stays as a whole the work stays as well
  const working = left.filter(
    (one) => one.kind !== 'opened' && !isGone(one) && !planned.staying.has(one.id),
  )
  const work = await planWork(tx, writer, working, world)
  const workOf = Map.groupBy(work.skipped, ([id]) => id)
  const why =
    part === null ? planned.skipped : await withoutHiddenLinks(tx, writer, planned.skipped)
  const skipped = left.flatMap((record) => {
    const ofWork = workOf.get(record.id) ?? []
    const places = planned.staying.has(record.id) ? [] : (over.get(record.id) ?? [])
    const all = [...(why.get(record.id) ?? []), ...places, ...ofWork.map(([, one]) => one)]
    return told(record, all, (path) => world.rows.get(record.id)?.view.shows(path) === true)
  })
  const prepared = preparedToUndo(planned.keyed, work)
  if (prepared.ids.length === 0)
    return { outcome: 'reverted', operationId: null, records: 0, skipped }
  const revert = await open()
  const written = await writeRows(tx, writer, revert, prepared)
  return { outcome: 'reverted', operationId: revert.id, records: written.length, skipped }
}

/** Whether `undoChanges` would begin with it. Locks nothing and writes nothing, so it may be otherwise a moment later. */
export async function mayUndoChanges(
  tx: ScopedDb,
  writer: RecordWriter,
  { operationId, actorId, part, own, undone }: ToUndo,
): Promise<boolean> {
  const records = await changesOfOperation(tx, writer, operationId, part)
  const members = await readMembers(tx, writer, records)
  const rows = await readRows(tx, writer, records)
  const rights = mayUndo({ writer, actorId, records, rows, members })
  if (rights === null) return false
  const asked = records.filter(({ id }) => rights.untouched.has(id))
  const { byOthers } = await changedSince(tx, writer, { own, undone, records: asked })
  return byOthers.size === 0 && (await movedOn(tx, writer, asked)).size === 0
}

/** An upload is undone part by part, and what has undone it not at all (decision 0034 §2). */
async function isOfUpload(
  tx: ScopedDb,
  { at }: RecordWriter,
  operationId: string,
): Promise<boolean> {
  const { rows } = await sql`
    select 1 from operation o
     where o.id = ${operationId}::uuid and ${inProject('o', at)}
       and (o.kind = 'import' or exists (
         select 1 from operation b
          where b.id = o.reverts_operation_id and ${inProject('b', at)} and b.kind = 'import'))`.execute(
    tx,
  )
  return rows.length > 0
}

async function undo(
  tx: ScopedDb,
  writer: RecordWriter,
  { operationId, requestId, people }: UndoAsked,
  clock: Clock,
): Promise<Undid> {
  const { access, models, userId, at } = writer
  const operation = await findOperation(
    ...([tx, { access, models, people, userId }, operationId, at] as const),
  )
  if (operation === null) return { outcome: 'not_found' }
  if (await isOfUpload(tx, writer, operationId)) return { outcome: 'not_revertible' }
  if (operation.state === 'reverted') return { outcome: 'already_reverted' }
  const isTooMany = operation.records > MOST_UNDONE
  if (operation.state === 'not_revertible' || isTooMany) return { outcome: 'not_revertible' }
  if (!(await takeOperation(tx, writer, operationId))) return { outcome: 'already_reverted' }
  const own = [operationId]
  const what = { operationId, actorId: operation.actorId, part: null, own, undone: [] }
  return undoChanges(tx, writer, what, {
    clock,
    open: () => openOperation(tx, writer, { kind: 'revert', requestId, reverts: operationId }),
  })
}

export async function undoOperation(
  tx: ScopedDb,
  writer: RecordWriter,
  asked: UndoAsked,
): Promise<Undid> {
  if (asked.person !== writer.userId) return { outcome: 'person_changed' }
  return restarting(async () => {
    const { timeZone, done } = await claimRequest(tx, writer, asked.requestId)
    if (done !== null)
      return done.reverts === asked.operationId
        ? { outcome: 'replayed', operationId: done.operationId, records: done.records.size }
        : { outcome: 'request_taken' }
    const clock = clockIn(timeZone)
    return clock === null ? { outcome: 'time_zone_unknown' } : undo(tx, writer, asked, clock)
  })
}
