/**
 * Links a text that fits no record on many records at once (decision 0034 §4a, the third way). The page sends the
 * records it was given (bind-check.ts) part by part, and all parts are one operation, found again by the id of the
 * request. Every record is written by the writer of every other write; what is new here is only that the text is still
 * the one the person has agreed to.
 */
import { createHash } from 'node:crypto'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { rowFilter } from '../../access/row-filter.ts'
import { both } from '../../access/sql-parts.ts'
import type { PlaceText } from '../model/place-text.ts'
import { isOpenList } from '../model/texts.ts'
import { bindTargets, MOST_BOUND, placeToBind } from '../read/bind-check.ts'
import type { BindPlace, RecordToBind, TextAskedAbout } from '../read/bind-check.ts'
import type { OptionsRefused } from '../read/field-options.ts'
import type { Misfit } from './fill-turns.ts'
import { openOperation, resumeOperation } from './operation.ts'
import type { Resumed } from './operation.ts'
import { prepareRows } from './prepare.ts'
import type { RowCode, RowRefused } from './refused.ts'
import { claimRequest } from './request.ts'
import type { DoneBefore } from './request.ts'
import { restarting } from './restart.ts'
import type { RequestRow } from './settled-row.ts'
import { clockIn } from './write-records.ts'
import { writeRows } from './write-rows.ts'
import type { RecordWriter } from './writer.ts'

export interface TextsToBind extends TextAskedAbout {
  /** Made by the client, once for all parts and all their repetitions. */
  readonly requestId: string
  /** On whose behalf the client sends it. */
  readonly person: string
  /** What a numbered place was called when the person agreed (model/place-text.ts). */
  readonly name?: PlaceText | undefined
  /** As `checkBind` gave it. */
  readonly target: RecordToBind
  /** As `checkBind` gave them, each once. */
  readonly items: readonly RecordToBind[]
  /**
   * The text itself, where the person agreed that what it says besides the record goes (`BindCandidate.leaves`). Without
   * it such a record is skipped, and `fields` says what would be gone (`text_left`).
   */
  readonly drops?: string | undefined
}

/** `text_changed`: another text stands there than the one that was agreed to, or none, or the record is somebody else's. */
export type BindCode = Exclude<RowCode, 'doubt_gone'> | 'text_changed'
export interface NotBound extends Pick<RowRefused, 'id' | 'fields'> {
  readonly code: BindCode
}

export type BoundTexts =
  | { readonly outcome: 'field_refused'; readonly refused: OptionsRefused }
  /** Of the whole request; nothing was written. */
  | {
      readonly outcome:
        | 'person_changed'
        | 'time_zone_unknown'
        /** The id of the request belongs to one that did something else. */
        | 'request_taken'
        /** The record to link to was changed or deleted, or the person does not see it any more; which is not said. */
        | 'target_changed'
        | 'too_many_records'
        | Extract<Resumed, { readonly ok: false }>['code']
    }
  | {
      readonly outcome: 'bound'
      /** Null: no part of the request has written anything yet. */
      readonly operationId: string | null
      /** Of this part, also when it came before. */
      readonly written: number
      /** In the order of the request; they keep their text. */
      readonly skipped: readonly NotBound[]
      /** Something of this part was written when it came before. */
      readonly replayed: boolean
      /** For the log and never for the answer. */
      readonly refused: readonly RowRefused[]
      readonly misfits: readonly Misfit[]
    }

/** How `source_ref` of such an operation begins, and of no other one. */
export const BINDS = 'text_bind:'

/** Says which work an operation is, without what stands in the records. */
const sourceOf = ({ type, path, text, target }: TextsToBind, { party }: BindPlace): string => {
  const work = JSON.stringify([type, path, text, party, target.id])
  return `${BINDS}${createHash('sha256').update(work).digest('hex')}`
}

/**
 * Those that stand as the person has seen them and have not the text, or are not of that company. Of a record that was
 * changed, or that they do not see, the writer says so. Before the locks: whatever changes the text changes the version,
 * which the writer asks for again.
 */
async function withoutText(
  tx: ScopedDb,
  { at }: RecordWriter,
  { writer: { read }, holds }: BindPlace,
  items: readonly RecordToBind[],
): Promise<ReadonlySet<string>> {
  const seenAt = new Map(items.map(({ id, version }) => [id, version]))
  const { rows } = await sql<RecordToBind>`
    select r.id, r.version from record r
     where ${both(
       sql<boolean>`r.id = any (${[...seenAt.keys()]}::uuid[])`,
       rowFilter(read, at).covers('r'),
       sql<boolean>`not (${holds('r')})`,
     )}`.execute(tx)
  return new Set(rows.filter(({ id, version }) => seenAt.get(id) === version).map(({ id }) => id))
}

/** The same change a cell asks for, with what the person agreed to. */
const rowOf = (
  { type, name, drops, target: { id: to } }: TextsToBind,
  { field, slot }: BindPlace,
  { id, version }: RecordToBind,
): RequestRow => ({
  ...{ op: 'update', type, id, version },
  changes: {
    [field.path]: isOpenList(field)
      ? { add: [{ id: to }], ...(drops === undefined ? {} : { drops }) }
      : slot === null
        ? { id: to }
        : { set: [{ slot, id: to, ...(name === undefined ? {} : { name }) }] },
  },
})

async function bindRest(
  tx: ScopedDb,
  writer: RecordWriter,
  asked: TextsToBind,
  {
    place,
    done,
    timeZone,
    sourceRef,
  }: {
    readonly place: BindPlace
    readonly done: DoneBefore | null
    readonly timeZone: string
    readonly sourceRef: string
  },
): Promise<BoundTexts> {
  const { type, requestId, target, items } = asked
  // before the records are locked: undoing begins with the operation as well
  const resumed =
    done === null ? null : await resumeOperation(tx, writer, done.operationId, 'bulk_edit')
  if (resumed?.ok === false) return { outcome: resumed.code }
  const rest = items.filter(({ id }) => done?.records.has(id) !== true)
  const before = items.length - rest.length
  const told = { outcome: 'bound', replayed: before > 0 } as const
  if (rest.length === 0) {
    const operationId = done?.operationId ?? null
    return { ...told, operationId, written: before, skipped: [], refused: [], misfits: [] }
  }
  const [there] = await bindTargets(tx, writer, type, place, [target.id])
  if (there?.version !== target.version) return { outcome: 'target_changed' }
  const clock = clockIn(timeZone)
  if (clock === null) return { outcome: 'time_zone_unknown' }

  const changed = await withoutText(tx, writer, place, rest)
  const rows = rest.filter(({ id }) => !changed.has(id)).map((item) => rowOf(asked, place, item))
  const prepared = await prepareRows(tx, writer, rows, clock)
  const { ids, refused, misfits } = prepared
  if ((done?.records.size ?? 0) + ids.length > MOST_BOUND) return { outcome: 'too_many_records' }
  let operation = resumed?.operation ?? null
  if (ids.length > 0) {
    // one record as well: the last operations show what was written as one change of many
    operation ??= await openOperation(tx, writer, { kind: 'bulk_edit', requestId, sourceRef })
    await writeRows(tx, writer, operation, prepared)
  }
  const why = new Map(refused.map((one) => [one.id, one]))
  const skipped = rest.flatMap(({ id }): readonly NotBound[] => {
    if (changed.has(id)) return [{ id, code: 'text_changed', fields: [] }]
    const one = why.get(id)
    // nothing is approved here, so that no row is told that its doubt is gone
    return one === undefined ? [] : [{ id, code: one.code as BindCode, fields: one.fields }]
  })
  const [operationId, written] = [operation?.id ?? null, before + ids.length]
  return { ...told, operationId, written, skipped, refused, misfits }
}

export async function bindTexts(
  tx: ScopedDb,
  writer: RecordWriter,
  asked: TextsToBind,
): Promise<BoundTexts> {
  // before the request is looked for: what it did is told to nobody else
  if (asked.person !== writer.userId) return { outcome: 'person_changed' }
  const place = await placeToBind(tx, writer, asked)
  if (!place.ok) return { outcome: 'field_refused', refused: place }
  return restarting(async () => {
    const { timeZone, done } = await claimRequest(tx, writer, asked.requestId)
    const sourceRef = sourceOf(asked, place)
    if (done !== null && (done.kind !== 'bulk_edit' || done.sourceRef !== sourceRef))
      return { outcome: 'request_taken' }
    return bindRest(tx, writer, asked, { place, done, timeZone, sourceRef })
  })
}
