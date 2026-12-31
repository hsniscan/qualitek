/**
 * Records a "new" row may already be (decision 0034 §3 and §4, 208): the same number where the stand-in is the same, a
 * number of which the file or the program leaves a part out, or one that is only written in another way. The columns of
 * the file never say whether it is asked: whoever loads the other form of a list first gets no second record either.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { both, existing, inProject, isLive } from '../../access/sql-parts.ts'
import { writablePaths } from '../../access/write.ts'
import { alike, sieveOf } from '../model/alike.ts'
import { foldKey } from '../model/fold.ts'
import type { RecordModel } from '../model/types.ts'
import { readStanding } from '../write/standing.ts'
import type { Standing, StandingLink } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { Numbered } from './compare-numbers.ts'
import type { FileRow } from './compare-rows.ts'
import type { MayReplace, Similar } from './contract.ts'

export interface Unfound {
  readonly row: FileRow
  readonly number: Numbered
}
interface Candidate {
  readonly id: string
  readonly parts: JsonObject
}

const textOf = (value: JsonValue | undefined): string => {
  if (typeof value === 'string') return value
  return value === undefined || value === null ? '' : JSON.stringify(value)
}

/** The links by which the records around a row are found: those of its number, and the ones that stand in. */
const anchorsOf = (model: RecordModel, standIn: Readonly<Record<string, string>>): string[] => [
  ...new Set([
    ...model.key.filter(({ as }) => as === 'link').map(({ field }) => field),
    ...Object.values(standIn),
  ]),
]
const valuesOf = (model: RecordModel): readonly string[] =>
  model.key.filter(({ as }) => as === 'value').map(({ field }) => field)

/** "field id" -> the records that point there. Told to nobody before it was asked who sees them. */
async function around(
  tx: ScopedDb,
  { at }: RecordWriter,
  model: RecordModel,
  anchors: readonly string[],
  ids: readonly string[],
): Promise<ReadonlyMap<string, readonly Candidate[]>> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<Candidate & { anchor: string }>`
    with k as materialized (
      select distinct k.from_id, k.field || ' ' || k.to_id::text as anchor from record_link k
       where k.to_id = any (${ids}::uuid[]) and k.field = any (${anchors}::text[])
         and ${both(inProject('k', at), isLive('k'))})
    select k.anchor, r.id, ${partsIn(model)} as parts from k join record r on r.id = k.from_id
     where ${existing('r', model.id, at)}`.execute(tx)
  return Map.groupBy(rows, ({ anchor }) => anchor)
}

const partsIn = (model: RecordModel): ReturnType<typeof sql> =>
  sql`jsonb_build_object(${sql.join(
    valuesOf(model).flatMap((name) => [sql.lit(name), sql`r.data -> ${sql.lit(name)}`]),
  )})`

/** Of a type whose number stands on nothing: every record with the same digits from two to nine. */
async function withDigits(
  tx: ScopedDb,
  { at }: RecordWriter,
  model: RecordModel,
  texts: readonly string[],
): Promise<readonly Candidate[]> {
  const [name] = valuesOf(model).slice(-1)
  const sieves = texts.map(sieveOf).flatMap((one) => ('digits' in one ? [one.digits] : []))
  if (name === undefined || sieves.length === 0) return []
  const value = sql`(r.data ->> ${sql.lit(name)})`
  const { rows } = await sql<Candidate>`
    select r.id, ${partsIn(model)} as parts from record r
     where ${existing('r', model.id, at)}
       and translate(${value}, translate(${value}, '23456789', ''), '') = any (${sieves}::text[])`.execute(
    tx,
  )
  return rows
}

const NOTHING_AROUND = { before: [], after: [] }
const isAlike = (a: string, b: string): boolean =>
  alike(a, [{ number: b }], NOTHING_AROUND).same.length > 0

interface Read {
  readonly fold: string
  readonly sieve: string
}
/** Each text is read once: a row stands beside hundreds of records, and most rows beside the same ones. */
function reading(): (text: string) => Read {
  const known = new Map<string, Read>()
  return (text) => {
    const before = known.get(text)
    if (before !== undefined) return before
    const read = { fold: foldKey(text), sieve: JSON.stringify(sieveOf(text)) }
    known.set(text, read)
    return read
  }
}

/** How the parts that are no link agree; null: it is another number. */
function agreement(
  names: readonly string[],
  read: (text: string) => Read,
  { values }: Numbered,
  { parts }: Candidate,
): 'equal' | 'alike' | null {
  let says: 'equal' | 'alike' = 'equal'
  for (const name of names) {
    const [ours, theirs] = [textOf(values.get(name)), textOf(parts[name])]
    const [own, other] = [read(ours), read(theirs)]
    if (own.fold === other.fold) continue
    if (ours === '' || theirs === '' || own.sieve !== other.sieve) return null
    if (!isAlike(ours, theirs)) return null
    says = 'alike'
  }
  return says
}

const targetOf = (standing: Standing, field: string): StandingLink | undefined =>
  standing.links?.find((link) => link.field === field)

/** Whether every part of the number that the file says otherwise may be written. */
function mayRenumber(
  writer: RecordWriter,
  model: RecordModel,
  row: FileRow,
  standing: Standing,
  mayReplace: MayReplace,
): boolean {
  if (standing.targets.update === null) return false
  const may = new Set(writablePaths(writer.access, model.id, standing.targets.update))
  return model.key
    .map(({ field }) => field)
    .filter((field) => row.cells.has(field) && !row.stoodIn.has(field))
    .filter((field) => row.links.get(field) !== targetOf(standing, field)?.target)
    .every((field) => may.has(field) && mayReplace(writer.access, model.id, field))
}

export interface SimilarAsked {
  readonly model: RecordModel
  /** Of the definition, whether it works in this file or not. */
  readonly standIn: Readonly<Record<string, string>>
  readonly mayReplace: MayReplace
}

export async function findSimilar(
  tx: ScopedDb,
  writer: RecordWriter,
  { model, standIn, mayReplace }: SimilarAsked,
  rows: readonly Unfound[],
): Promise<ReadonlyMap<FileRow, readonly Similar[]>> {
  if (rows.length === 0) return new Map()
  const anchors = anchorsOf(model, standIn)
  const pointsTo = ({ links }: FileRow): string[] =>
    anchors.flatMap((field) => {
      const id = links.get(field)
      return id === undefined ? [] : [`${field} ${id}`]
    })
  const ids = rows.flatMap(({ row }) => anchors.flatMap((field) => row.links.get(field) ?? []))
  const near = await around(tx, writer, model, anchors, [...new Set(ids)])
  const [own] = valuesOf(model).slice(-1)
  const isFree = !model.key.some(({ as }) => as === 'link')
  const numbers = rows.map(({ number }) => textOf(number.values.get(own ?? '')))
  const loose = isFree ? await withDigits(tx, writer, model, numbers) : []
  const looseBy = Map.groupBy(loose, ({ parts }) =>
    JSON.stringify(sieveOf(textOf(parts[own ?? '']))),
  )
  const [names, read] = [valuesOf(model), reading()]
  const meant = rows.map(({ row, number }, n) => {
    const beside = pointsTo(row).flatMap((anchor) => near.get(anchor) ?? [])
    const all = [...beside, ...(looseBy.get(JSON.stringify(sieveOf(numbers[n] ?? ''))) ?? [])]
    const agreed = new Map(
      all.flatMap((one) => {
        const how = agreement(names, read, number, one)
        return how === null ? [] : [[one.id, how] as const]
      }),
    )
    return { row, agreed }
  })
  const asked = [...new Set(meant.flatMap(({ agreed }) => [...agreed.keys()]))]
  const standing =
    asked.length === 0
      ? new Map<string, Standing>()
      : await readStanding(tx, writer, {
          ...{ ids: new Map([[model.id, asked]]), links: asked, rows: [] },
        })

  const similarTo = (
    row: FileRow,
    one: Standing,
    how: 'equal' | 'alike',
  ): Omit<Similar, 'canWrite'> | null => {
    const { id, key } = one
    const pair = Object.entries(standIn).find(([, by]) => {
      const ours = row.links.get(by)
      return ours !== undefined && one.view.shows(by) && targetOf(one, by)?.target === ours
    })
    if (pair !== undefined && how === 'equal') {
      const [holder, by] = pair.map((field) => targetOf(one, field))
      const isStoodIn =
        holder?.isSeen === true &&
        by?.isSeen === true &&
        foldKey(holder.targetKey) === foldKey(by.targetKey)
      return { id, key, why: 'stand_in', stoodIn: isStoodIn }
    }
    let isPartLeftOut = false
    for (const { field, as } of model.key) {
      if (as === 'value') continue
      const theirs = as === 'link' ? targetOf(one, field)?.target : textOf(one.data[field])
      const ours = row.links.get(field)
      if ((ours ?? '') === (theirs ?? '')) continue
      if (ours !== undefined && theirs !== undefined && theirs !== '') return null
      isPartLeftOut = true
    }
    if (isPartLeftOut) return how === 'equal' ? { id, key, why: 'no_part', stoodIn: false } : null
    return { id, key, why: 'spelling', stoodIn: false }
  }
  return new Map(
    meant.map(({ row, agreed }) => [
      row,
      [...agreed].flatMap(([id, how]): Similar[] => {
        const one = standing.get(id)
        if (one === undefined || one.inBin) return []
        const similar = similarTo(row, one, how)
        const canWrite = mayRenumber(writer, model, row, one, mayReplace)
        return similar === null ? [] : [{ ...similar, canWrite }]
      }),
    ]),
  )
}
