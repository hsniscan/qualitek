/** The list of operations with the names of who did them (decision 0019 §8). */
import type { ScopedDb } from '@qualitek/db/query'
import { listOperations } from '../../access/operation-list.ts'
import type { ListedOperation, OperationPage } from '../../access/operation-list.ts'
import { tellActors } from '../../access/people-of-records.ts'
import { Told } from '../../access/told.ts'
import type { ToldValue } from '../../access/told.ts'
import type { PeopleLevel } from '../../access/types.ts'
import type { RecordReader } from './load.ts'

export interface ToldOperation extends Omit<ListedOperation, 'actor'> {
  /** Null: nobody of the project any more. */
  readonly actor: ToldValue | null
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
  return listed.map(({ actor, ...rest }) => ({ ...rest, actor: Told.valueOf(tell(actor)) }))
}
