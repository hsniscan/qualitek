/** The list of operations with the names of who did them, and of an import how far it is (decisions 0019 §8, 0034). */
import type { ScopedDb } from '@qualitek/db/query'
import { listOperations } from '../../access/operation-list.ts'
import type { ListedOperation, OperationPage } from '../../access/operation-list.ts'
import { tellActors } from '../../access/people-of-records.ts'
import { Told } from '../../access/told.ts'
import type { ToldValue } from '../../access/told.ts'
import type { Access, PeopleLevel } from '../../access/types.ts'
import type { ImportRunView } from '../import/contract.ts'
import { importRunsOf } from '../import/run.ts'
import type { RecordReader } from './load.ts'

/** What the row of an import says of its upload. */
export interface ToldRun extends Pick<
  ImportRunView,
  'id' | 'status' | 'isStale' | 'canResume' | 'canUndo' | 'fileName'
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
  const { id, status, isStale, canResume, canUndo, fileName } = run
  return {
    ...{ id, status, isStale, canResume, canUndo, fileName },
    type: access.record(run.type, 'read') === null ? null : run.type,
    counts: countsOf(run),
  }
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
