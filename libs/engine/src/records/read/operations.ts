/** The list of operations with the names of who did them, and of an import how far it is (decisions 0019 §8, 0034). */
import type { ScopedDb } from '@qualitek/db/query'
import { actorFor } from '../../access/actor.ts'
import { listOperations } from '../../access/operation-list.ts'
import type { ListedOperation, OperationPage } from '../../access/operation-list.ts'
import { tellActors } from '../../access/people-of-records.ts'
import { Told } from '../../access/told.ts'
import type { ToldValue } from '../../access/told.ts'
import type { Access, PeopleLevel } from '../../access/types.ts'
import type { ImportRunView } from '../import/contract.ts'
import { importRunsOf, untoldRuns } from '../import/run.ts'
import type { RecordReader } from './load.ts'

/** What the row of an import says of its upload. */
export interface ToldRun extends Pick<
  ImportRunView,
  'id' | 'status' | 'isStale' | 'canResume' | 'canUndo' | 'fileName' | 'emptyColumns'
> {
  /** Null: the person reads no records of the type. */
  readonly type: string | null
  /**
   * Of the whole file. Null for whoever the upload tells no number (`viewOfRun` says who): `records` of the operation
   * says how many of them they see, and these would say how many there are besides.
   */
  readonly counts: ToldCounts | null
}
interface ToldCounts {
  readonly planned: number
  readonly opened: number
  readonly changed: number
  readonly refused: number
  readonly texts: number
}

export interface ToldOperation extends Omit<ListedOperation, 'actor'> {
  /** Null: nobody of the project any more. */
  readonly actor: ToldValue | null
  /** Of an import only; null also of one that no upload is known of. */
  readonly import: ToldRun | null
}

function countsOf(run: ImportRunView): ToldCounts | null {
  const { planned, opened, changed, refused, texts } = run
  const isTold =
    planned !== null && opened !== null && changed !== null && refused !== null && texts !== null
  return isTold ? { planned, opened, changed, refused, texts } : null
}

function toldRun(access: Access, run: ImportRunView): ToldRun {
  const { id, status, isStale, canResume, canUndo, fileName, emptyColumns } = run
  return {
    ...{ id, status, isStale, canResume, canUndo, fileName },
    type: access.record(run.type, 'read') === null ? null : run.type,
    counts: countsOf(run),
    ...(emptyColumns === undefined ? {} : { emptyColumns }),
  }
}

/** As the list has it. Without an operation the id is that of the upload, which no page goes on after. */
async function tellOwnRuns(
  tx: ScopedDb,
  { access, models, userId, at }: RecordReader,
  people: PeopleLevel,
  page: Parameters<typeof untoldRuns>[2],
): Promise<readonly ToldOperation[]> {
  const runs = await untoldRuns(tx, { access, models, userId, at }, page)
  if (runs.length === 0) return []
  const actorOf = actorFor({ access, userId, seesPeople: people !== null })
  const actors = runs.map(({ by, partyId }) => actorOf({ userId: by, partyId }))
  const tell = await tellActors(tx, actors)
  return runs.map(({ view, operationId, startedAt }, i) => {
    const actor = actors[i]
    return {
      ...{
        id: operationId ?? view.id,
        kind: 'import',
        startedAt,
        revertsId: null,
        state: 'not_revertible',
      },
      ...{ detail: null, records: 0, canRevert: false, import: toldRun(access, view) },
      actor: actor === undefined ? null : Told.valueOf(tell(actor)),
    }
  })
}

export interface ToldPage {
  /** At most `limit` operations, and between them the uploads of the person these do not tell of. */
  readonly operations: readonly ToldOperation[]
  /** `before` of the next page; null: this is the last one. */
  readonly next: string | null
}

/** One page; whoever uploads finds all of theirs on it, an upload that wrote nothing where it began. */
export async function tellOperationPage(
  tx: ScopedDb,
  reader: RecordReader,
  people: PeopleLevel,
  { limit, ...asked }: OperationPage,
): Promise<ToldPage> {
  // one more than is given says whether there are any
  const found = await tellOperations(tx, reader, people, { ...asked, limit: limit + 1 })
  const page = found.slice(0, limit)
  const next = found.length > limit ? (page.at(-1)?.id ?? null) : null
  if (asked.bulk !== true) return { operations: page, next }
  const told = page.map(({ id }) => id)
  const around = { before: asked.before ?? null, after: next, told }
  const operations = [...page]
  for (const run of await tellOwnRuns(tx, reader, people, around)) {
    const at = operations.findIndex(({ startedAt }) => startedAt <= run.startedAt)
    operations.splice(at === -1 ? operations.length : at, 0, run)
  }
  return { operations, next }
}

export async function tellOperations(
  tx: ScopedDb,
  { access, models, userId, at }: RecordReader,
  people: PeopleLevel,
  page: OperationPage,
): Promise<readonly ToldOperation[]> {
  const listed = await listOperations(tx, { access, models, userId, people }, page, at)
  const tell = await tellActors(
    tx,
    listed.map(({ actor }) => actor),
  )
  const imports = listed.flatMap(({ id, kind }) => (kind === 'import' ? [id] : []))
  const runs = await importRunsOf(tx, { access, userId, at }, imports)
  return listed.map(({ actor, ...rest }) => {
    const run = runs.get(rest.id)
    return {
      ...rest,
      actor: Told.valueOf(tell(actor)),
      import: run === undefined ? null : toldRun(access, run),
    }
  })
}
