/** The list of operations with the names of who did them, and of an import how far it is (decisions 0019 §8, 0034). */
import type { ScopedDb } from '@qualitek/db/query'
import { listOperations } from '../../access/operation-list.ts'
import type { ListedOperation, OperationPage } from '../../access/operation-list.ts'
import { tellActors } from '../../access/people-of-records.ts'
import { Told } from '../../access/told.ts'
import type { ToldValue } from '../../access/told.ts'
import type { Access, PeopleLevel } from '../../access/types.ts'
import type { ImportRunsOf, ImportRunView } from '../import/contract.ts'
import type { RecordReader } from './load.ts'

/** What the row of an import says of its upload. */
export interface ToldRun extends Pick<
  ImportRunView,
  'id' | 'status' | 'isStale' | 'canResume' | 'canUndo' | 'fileName'
> {
  /** Null: the person reads no records of the type. */
  readonly type: string | null
  /**
   * Of the whole file. Null for whoever is not told its name: `records` of the operation says how many of them they
   * see, and these would say how many there are besides.
   */
  readonly counts: Pick<
    ImportRunView,
    'planned' | 'opened' | 'changed' | 'refused' | 'texts'
  > | null
}

export interface ToldOperation extends Omit<ListedOperation, 'actor'> {
  /** Null: nobody of the project any more. */
  readonly actor: ToldValue | null
  /** Of an import only; null also of one that no upload is known of. */
  readonly import: ToldRun | null
}

/** Until the uploads are kept (part 8-1b), there is none. */
const noRuns: ImportRunsOf = () => Promise.resolve(new Map())

function toldRun(access: Access, run: ImportRunView): ToldRun {
  const { id, status, isStale, canResume, canUndo, fileName } = run
  const { planned, opened, changed, refused, texts } = run
  return {
    ...{ id, status, isStale, canResume, canUndo, fileName },
    type: access.record(run.type, 'read') === null ? null : run.type,
    counts: fileName === null ? null : { planned, opened, changed, refused, texts },
  }
}

export async function tellOperations(
  tx: ScopedDb,
  { access, models, userId, at }: RecordReader,
  people: PeopleLevel,
  page: OperationPage,
  importRunsOf: ImportRunsOf = noRuns,
): Promise<readonly ToldOperation[]> {
  const listed = await listOperations(tx, { access, models, userId, people }, page, at)
  const tell = await tellActors(
    tx,
    listed.map(({ actor }) => actor),
  )
  const imports = listed.flatMap(({ id, kind }) => (kind === 'import' ? [id] : []))
  const runs = imports.length === 0 ? null : await importRunsOf(tx, { access, userId, at }, imports)
  return listed.map(({ actor, ...rest }) => {
    const run = runs?.get(rest.id)
    return {
      ...rest,
      actor: Told.valueOf(tell(actor)),
      import: run === undefined ? null : toldRun(access, run),
    }
  })
}
