/** The record of a card (decision 0032, part A): as every single record is read, with what of the card hangs on it. */
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { pastLinks } from '../../cards/card.ts'
import { readerOf } from '../../cards/fields.ts'
import { conditionsOf, pastConditions, unmetOn } from '../../cards/unmet.ts'
import { clockAt } from '../model/clock.ts'
import type { RecordReader } from './load.ts'
import { clockOf } from './list-records.ts'
import { readRecord } from './read-records.ts'
import type { SingleRecord } from './read-records.ts'

export interface CardRecord extends SingleRecord {
  /** The fields the person sees whose condition does not hold on this record: they say nothing on it. */
  readonly unmet: readonly string[]
}

/** Null: the person does not see the record, or there is none. */
export async function readCardRecord(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  id: string,
): Promise<CardRecord | null> {
  const card = readerOf(reader.access, grant.type)
  if (card === null) return null
  const past = [...pastLinks(card), ...pastConditions(card)]
  const record = await readRecord(tx, reader, grant, id, past)
  if (record === null) return null
  if (conditionsOf(card).length === 0) return { ...record, unmet: [] }
  // the lists answer that the zone of the project is not known; one day more or less is all that hangs on it here
  const clock = (await clockOf(tx, reader)) ?? clockAt(new Date(), 'UTC')
  return { ...record, unmet: unmetOn(card, record.values, clock) }
}
