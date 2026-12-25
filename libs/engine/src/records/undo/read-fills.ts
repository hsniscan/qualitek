/**
 * What undoing asks of the rules of the records it changes (decision 0030 §6): read only when the operation has touched
 * something a rule looks up by or writes, and in four statements, however many records there are.
 */
import type { JsonObject } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import { writeChange } from '../model/change-path.ts'
import { ownerOf, pairValues, samePlace } from '../model/fills.ts'
import type { Fill, ValuePlace } from '../model/fills.ts'
import { readLeft, readPasts, readRuleRows } from '../write/fill-facts.ts'
import type { PlaceOf } from '../write/fill-facts.ts'
import { giving } from '../write/fill-turns.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { Undone } from './changes.ts'
import { isValueChange } from './plan-fields.ts'
import type { ValueChange } from './plan-fields.ts'
import { placesOf, touchedFills } from './plan-fills.ts'
import type { FillsAsked } from './plan-fills.ts'

interface Touched {
  readonly id: string
  readonly data: JsonObject
  readonly fills: readonly Fill[]
  readonly changes: readonly ValueChange[]
}

/** The values whose history decides whose they are: today, and before the operation. */
function unsurePlaces({ id, data, fills, changes }: Touched): readonly PlaceOf[] {
  return fills.flatMap(({ pairs }) =>
    pairs.flatMap((pair): readonly PlaceOf[] => {
      const now = pairValues(pair, data)
      const old = pair.parts.map(({ place }, i) => {
        const change = changes.find((one) => samePlace(one.place, place))
        return change === undefined ? (now[i] ?? null) : change.old
      })
      const [today, before] = [ownerOf(pair, now), ownerOf(pair, old)]
      const asks = today === null || today === 'person' || before === null
      return asks ? [{ record: id, place: pair.parts[0].place }] : []
    }),
  )
}

const pathsOf = (places: readonly ValuePlace[]): readonly string[] => [
  ...new Set(places.map((place) => writeChange(place).path)),
]

/** By record; one no rule has to be asked for is not among them. */
export async function readFills(
  tx: ScopedDb,
  writer: RecordWriter,
  {
    operationId,
    records,
    dataOf,
  }: {
    readonly operationId: string
    readonly records: readonly Undone[]
    readonly dataOf: (id: string) => JsonObject | undefined
  },
): Promise<ReadonlyMap<string, FillsAsked>> {
  const touched = records.flatMap(({ id, type, changes: all }): readonly Touched[] => {
    const [data, changes] = [dataOf(id), all.filter(isValueChange)]
    const fills = touchedFills(writer.models.fills.get(type) ?? [], changes)
    return data === undefined || fills.length === 0 ? [] : [{ id, data, fills, changes }]
  })
  if (touched.length === 0) return new Map()
  const fills = [...new Set(touched.flatMap((one) => one.fills))]
  const rows = await readRuleRows(
    tx,
    writer,
    fills.map(({ table }) => table),
  )
  const give = giving(rows)
  const leftOf = await readLeft(tx, writer, {
    since: new Map(
      touched.map(({ id, changes }) => [id, Math.max(...changes.map(({ seq }) => seq))]),
    ),
    paths: pathsOf(fills.flatMap(placesOf)),
  })
  const pastOf = await readPasts(tx, writer, touched.flatMap(unsurePlaces))
  return new Map(
    touched.map(({ id: record, fills: own }) => [
      record,
      {
        ...{ fills: own, give, operation: operationId },
        pastOf: (place) => pastOf({ record, place }),
        leftOf: (place) => leftOf({ record, place }),
      },
    ]),
  )
}
