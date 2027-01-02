/**
 * Records by their ids, as one person may see them (decision 0019 §1, §7). The single record, the page of a list and
 * the answer of a write all come from here: what one of them leaves out, no other gives.
 *
 * A raw row stays inside: the rows are marked by the filter of the person's grant (marked-rows.ts), who is named in them
 * is translated (people-of-records.ts), and what comes out is what the projection lets through (access/project.ts).
 */
import type { ScopedDb } from '@qualitek/db/query'
import type { JsonObject } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { RecordGrant, SeeAction } from '../../access/grant.ts'
import { tellPeople } from '../../access/people-of-records.ts'
import type { PersonAsked } from '../../access/people-of-records.ts'
import { createProjector } from '../../access/project.ts'
import type { RowValues } from '../../access/project.ts'
import type { RowCan } from '../../access/row-rights.ts'
import { Told } from '../../access/told.ts'
import { standingPlace, TEXTS, textsOf } from '../model/texts.ts'
import type { RecordModel } from '../model/types.ts'
import { doubtsIn } from './doubts.ts'
import type { DoubtTold } from './doubts.ts'
import { loadRecords } from './load.ts'
import type { MarkedRecord, RecordReader } from './load.ts'
import { openToWriting } from './open-to-writing.ts'
import { partiesInKey, shownKey } from './names.ts'
import type { OldKey } from './names.ts'
import { previousKeys } from './old-keys.ts'
import { partiesBy } from './parties.ts'
import { partiesInLinks, shapeValues } from './shape.ts'
import { recordValues } from './values.ts'
import type { Tell } from './values.ts'
import { wantedFields } from './wanted.ts'
import type { ReadFields } from './wanted.ts'

export type { RecordReader } from './load.ts'

export interface ReadRecord {
  readonly id: string
  readonly version: number
  /** Null: records of the type have no key, and are not called by their id. */
  readonly key: string | null
  /** Every field that was asked for and is seen, null when it is empty; one that is not seen is not there. */
  readonly values: RowValues
  /** Fields left out on this record only, because records of others are in them too. */
  readonly closed: readonly string[]
  /**
   * Texts that do not fit their fields, by path as `$text` has it (decision 0034 §4a); left out when there are none.
   * In `values` such a place is empty.
   */
  readonly texts?: Readonly<Record<string, string>>
  /**
   * Values that may stand and may be wrong (decision 0034 §4c), of the fields in the answer; left out when there are
   * none.
   */
  readonly doubts?: readonly DoubtTold[]
  /** The same, where somebody has said that the value is right: no mark is drawn. */
  readonly approved?: readonly DoubtTold[]
  /** What the person may do with it; not said of a record in the bin, which whoever sees it there may bring back. */
  readonly can?: RowCan
}

export interface SingleRecord extends ReadRecord {
  /** The keys it had before, the newest first; only of a type that shows them (key_history). */
  readonly previousKeys?: readonly OldKey[]
}

/** Whether the field of a path is in the answer: whoever does not see it is told nothing of it. */
const isIn =
  (model: RecordModel, values: Readonly<Record<string, unknown>>) =>
  (key: string): boolean => {
    const place = standingPlace(model, key)
    if (place === null) return false
    const [name = '', part] = place.path.split('.')
    if (!Object.hasOwn(values, name)) return false
    if (part === undefined) return true
    const items = values[name]
    const parts = isObject(items) && place.item !== null ? items[place.item] : undefined
    return isObject(parts) && Object.hasOwn(parts, part)
  }

function shownTexts(
  model: RecordModel | undefined,
  data: JsonObject,
  values: Readonly<Record<string, unknown>>,
): Pick<ReadRecord, 'texts'> {
  if (model === undefined || !Object.hasOwn(data, TEXTS)) return {}
  const isShown = isIn(model, values)
  const shown = Object.entries(textsOf(data)).filter(([key]) => isShown(key))
  return shown.length === 0 ? {} : { texts: Object.fromEntries(shown) }
}

/** Who and which parties the values name: they are made once only to find that out. */
function askedIn(
  { models }: RecordReader,
  loaded: readonly MarkedRecord<SeeAction>[],
): { readonly people: ReadonlyMap<string, PersonAsked>; readonly parties: ReadonlySet<string> } {
  const people = new Map<string, PersonAsked>()
  const parties = new Set<string>()
  const tell: Tell = {
    person: (userId, did, { id: recordId, type, opened_for }) => {
      const asked = { userId, did, recordId, type, openedFor: opened_for }
      people.set(askedName(asked), asked)
      return null
    },
    party: (id) => {
      parties.add(id)
      return null
    },
  }
  for (const { record } of loaded) recordValues(record, { models, tell })
  return { people, parties }
}

const askedName = ({ userId, did, recordId }: Omit<PersonAsked, 'type' | 'openedFor'>): string =>
  [userId, did, recordId].join(' ')

/** What stands in the place of the ids. */
async function teller<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  action: A,
  loaded: readonly MarkedRecord<A>[],
): Promise<Tell> {
  const { people, parties } = askedIn(reader, loaded)
  const told = await tellPeople(tx, { ...reader, action }, [...people.values()], reader.at)
  const named = await partiesBy(tx, 'id', [...parties], reader.at)
  return {
    person: (userId, did, { id: recordId }) => {
      const asked = people.get(askedName({ userId, did, recordId }))
      return (asked === undefined ? null : told.get(asked)) ?? null
    },
    party: (id) => {
      const party = named.get(id)
      return party === undefined ? null : new Told({ id, name: party.name })
    },
  }
}

/**
 * Those of the records that the grant covers, each once and in the order of `ids`; one that is not seen, not there or
 * of another type is left out and nobody is told why. `fields`: paths of a view; whoever takes them from a request asks
 * isShown first, since a path nobody knows is an error here and one the person does not see is just not in the answer.
 * `bin`: the deleted ones instead, of those the person may delete; their links ended with them. By a grant to export
 * nothing is there that only the right to read shows, and nothing is said of what may be done (`can`).
 */
export async function readRecords<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<A>,
  ids: readonly string[],
  fields: ReadFields = 'all',
  bin?: RecordGrant<'delete'>,
): Promise<readonly ReadRecord[]> {
  const { access, models, at } = reader
  const { type } = grant
  const wanted = wantedFields(access, grant, fields)
  const loaded = await loadRecords(tx, reader, grant, { ids, wanted, bin })
  if (loaded.length === 0) return []
  const tell = await teller(tx, reader, grant.action, loaded)
  const project = createProjector(access, grant)
  const model = models.types.get(type)
  const open = openToWriting(model)
  const doubtsOn = await doubtsIn(tx, reader, grant)
  const projected = loaded.flatMap(({ record, marks, can }) => {
    const { id, version, key } = record.stored
    const row = project({ id, version, key, values: recordValues(record, { models, tell }) }, marks)
    if (row === null) return []
    const texts = shownTexts(model, record.stored.data, row.values)
    const isShown = model === undefined ? () => false : isIn(model, row.values)
    const may = can === null ? null : open(can)
    const told = doubtsOn(record.stored.data, marks, may?.writable ?? [])
    const [doubts, approved] = [told.doubts, told.approved].map((all) =>
      all.filter(({ path }) => isShown(path)),
    )
    return [
      {
        ...{ ...row, ...texts },
        ...(doubts?.length ? { doubts } : {}),
        ...(approved?.length ? { approved } : {}),
        ...(may === null ? {} : { can: may }),
      },
    ]
  })
  const inKeys = projected.flatMap(({ key, values }) => [
    ...partiesInKey(key),
    ...partiesInLinks(reader, type, values),
  ])
  const parties = await partiesBy(tx, 'key', inKeys, at)
  return projected.map(({ key, values, ...rest }) => ({
    ...rest,
    key: shownKey(model, key, parties),
    values: shapeValues(reader, type, values, parties),
  }))
}

/**
 * One record with every field; null when the person does not see it or there is none. `past`: paths past its links that
 * are read with it.
 */
export async function readRecord(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  id: string,
  past: readonly string[] = [],
): Promise<SingleRecord | null> {
  const [record] = await readRecords(tx, reader, grant, [id], { past })
  if (record === undefined) return null
  const hasHistory = reader.models.types.get(grant.type)?.keyHistory === true
  return hasHistory
    ? { ...record, previousKeys: await previousKeys(tx, reader, grant, id) }
    : record
}
