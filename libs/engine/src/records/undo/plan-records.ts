/**
 * What becomes of the records of an operation that is undone (decision 0019 §6). Whoever stays as it is changes the
 * answers of the others: a record that is still pointed to stays, one that does not come back takes no link to it with
 * it, a number that is not given back is free for nobody. So all of it is asked of how things stand when the write is
 * done, and asked again until nobody stays behind any more.
 */
import type { Clock } from '../model/clock.ts'
import type { RecordModel } from '../model/types.ts'
import { changedKeys } from '../model/data.ts'
import { SettledWrite } from '../model/settle.ts'
import type { HoldsLink } from '../model/text-plan.ts'
import { breather } from '../write/breath.ts'
import { keyHolders } from '../write/keys.ts'
import { RowRefused } from '../write/refused.ts'
import { withKeys } from '../write/rekey.ts'
import type { Keyed, KeysAsked } from '../write/rekey.ts'
import type { Linkers } from '../write/rules.ts'
import { revived } from '../write/settle-rows.ts'
import type { AcceptedRow, RevivedRow, UpdatedRow } from '../write/settled-row.ts'
import type { Standing } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { ScopedDb } from '@qualitek/db/query'
import type { Undone } from './changes.ts'
import { isValueChange, neededOn, planFields } from './plan-fields.ts'
import type { FillsAsked } from './plan-fills.ts'
import { isLinkChange, planLinkUndo } from './plan-links.ts'
import type { LaterParts } from './plan-parts.ts'
import { isRowChange, planTableUndo } from './plan-tables.ts'
import { skip, skipsOf } from './skipped.ts'
import { isOfApproval, planOks } from './plan-oks.ts'
import { planTexts } from './plan-texts.ts'
import type { Skip } from './skipped.ts'
import type { World } from './world.ts'

export interface PlanAsked {
  readonly writer: RecordWriter
  readonly clock: Clock
  readonly records: readonly Undone[]
  readonly world: World
  readonly later: LaterParts
  readonly linkers: ReadonlyMap<string, Linkers>
  /** Of the records a rule has to be asked for. */
  readonly fills: ReadonlyMap<string, FillsAsked>
  /** Records that stay as they are whatever becomes of the others, and why. */
  readonly staying: ReadonlyMap<string, readonly Skip[]>
}

export interface PlannedRecords {
  readonly keyed: Keyed
  /** Record -> what of it stays as it is. */
  readonly skipped: ReadonlyMap<string, readonly Skip[]>
  /** Those that stay as a whole. */
  readonly staying: ReadonlySet<string>
}

interface Found {
  readonly record: Undone
  readonly model: RecordModel
  readonly now: Standing
}

const goesAway = ({ kind }: Undone): boolean => kind === 'opened' || kind === 'restored'

/** The record with its old values, or null when nothing of it is left to undo. */
function changedBack(
  { record: { id, changes: whole, asked }, model, now }: Found,
  { writer, world: { members }, later, clock, fills: rules }: PlanAsked,
  isThere: (id: string) => boolean,
): { readonly row: UpdatedRow | null; readonly skipped: readonly Skip[] } {
  const holds =
    (links: readonly { readonly field: string; readonly position: number }[]): HoldsLink =>
    (name, slot) =>
      links.some(({ field, position }) => field === name && (slot === null || position === slot))
  const all = whole.filter((change) => !isOfApproval(change))
  const standing = now.links ?? []
  const before = { data: now.data, holdsLink: holds(standing), links: standing, asked }
  const texts = planTexts(model, before, all, rules.get(id) ?? null)
  const { changes, unlessText } = texts
  const fields = planFields(model, now.data, changes.filter(isValueChange), {
    ...{ clock, fills: texts.fills, unlessText },
  })
  const needs = neededOn(model, fields.after, clock)
  const links = planLinkUndo(changes.filter(isLinkChange), {
    ...{ model, members, later, isThere, needs: unlessText(needs), now: now.links ?? [] },
  })
  const tables = planTableUndo(changes.filter(isRowChange), {
    ...{ model, members, later, needs, now: now.rows ?? [] },
  })
  // whether a text comes back is only known once the links are planned
  const settled = texts.settle(fields.after, holds(links.links.after), needs)
  const oks = planOks(writer.models.doubts.get(model.id) ?? [], settled.after, whole)
  const data = changedKeys(now.data, oks.after)
  const skipped = [
    ...[...texts.skipped, ...fields.skipped, ...links.skipped, ...tables.skipped],
    ...[...settled.skipped, ...oks.skipped],
  ]
  const isSame =
    Object.keys(data).length === 0 && links.links.changesNothing && tables.rows.changesNothing
  if (isSame) return { row: null, skipped }
  const write = new SettledWrite({
    ...{ data, filled: fields.filled, said: [], tables: new Map(), missingFiles: [] },
    // which fields are written, for the words of a refusal; what becomes of them stands in `links`
    links: new Map(
      [...links.links.byField.keys()].map((name) => [
        name,
        { form: 'edit', add: [], remove: [], update: [] },
      ]),
    ),
  })
  return {
    skipped,
    row: {
      ...{ op: 'update', id, model, now, write, after: oks.after },
      ...{ links: links.links, rows: tables.rows, sees: now.view.shows },
    },
  }
}

/** So many records are worked out before the others are asked for. */
const PIECE = 200

export async function planRecords(tx: ScopedDb, asked: PlanAsked): Promise<PlannedRecords> {
  const { writer, clock, records, world, linkers } = asked
  const { facts, chain, beside, standing, roots, targets } = world
  const breathe = breather()
  const stays = new Map(asked.staying)
  const found = records.flatMap((record): readonly Found[] => {
    const [model, now] = [writer.models.types.get(record.type), standing.get(record.id)]
    return model === undefined || now === undefined ? [] : [{ record, model, now }]
  })
  const byKind = Map.groupBy(found, ({ record }) =>
    record.kind === 'deleted' ? 'back' : goesAway(record) ? 'away' : 'changed',
  )
  const [back, away, changed] = [
    byKind.get('back') ?? [],
    byKind.get('away') ?? [],
    byKind.get('changed') ?? [],
  ]
  const isGoing = ({ record: { id } }: Found): boolean => !stays.has(id)

  const coming = new Map<string, RevivedRow>()
  const isAway = new Set<string>()
  const willCome = new Set(back.filter(isGoing).map(({ record }) => record.id))
  const isThere = (id: string): boolean =>
    willCome.has(id) || (targets.get(id)?.isLive === true && !isAway.has(id))
  /** Record -> those that come back with a link to it. */
  const comingTo = new Map<string, Found[]>()
  for (const one of back)
    for (const { target } of world.ended.get(one.record.id) ?? []) {
      const all = comingTo.get(target)
      if (all === undefined) comingTo.set(target, [one])
      else all.push(one)
    }
  /** Works out the records that come back, and again those that point to one that does not. */
  const bringBack = (first: readonly Found[]): void => {
    const waiting = new Set(first)
    // a set is walked with what is added on the way
    for (const one of waiting) {
      waiting.delete(one)
      const { id } = one.record
      if (!willCome.has(id)) continue
      const links = (world.ended.get(id) ?? []).map((link) => ({
        ...link,
        isLive: isThere(link.target),
      }))
      const row = revived(
        { op: 'restore', id, model: one.model, now: one.now },
        { ended: new Map([[id, links]]), deleted: new Set(), clock },
      )
      if (!(row instanceof RowRefused)) {
        coming.set(id, row)
        continue
      }
      stays.set(id, skipsOf(row))
      willCome.delete(id)
      coming.delete(id)
      for (const user of comingTo.get(id) ?? []) waiting.add(user)
    }
  }

  const keysAsked: Omit<KeysAsked, 'renamed'> = {
    ...{ writer, chain, counters: new Map(), lost: new Set() },
    around: { facts, linkers, beside },
    keyNow: new Map([
      ...[...standing.values()].flatMap(({ links }) =>
        (links ?? []).map(({ target, targetKey }) => [target, targetKey] as const),
      ),
      ...chain.map(({ id, key }) => [id, key] as const),
      ...[...standing.values()].map(({ id, key }) => [id, key] as const),
    ]),
    holdersOf: (keys) => keyHolders(tx, writer, keys),
  }
  for (let first = back; ;) {
    isAway.clear()
    for (const one of away) if (isGoing(one)) isAway.add(one.record.id)
    bringBack(first)
    const partly = new Map<string, readonly Skip[]>()
    const rows = new Map<string, AcceptedRow>()
    let worked = 0
    for (const one of changed) {
      if (!isGoing(one)) continue
      const { row, skipped } = changedBack(one, asked, isThere)
      partly.set(one.record.id, skipped)
      if (row !== null) rows.set(one.record.id, row)
      worked += 1
      if (worked % PIECE === 0) await breathe()
    }
    for (const { record, model, now } of away)
      if (isAway.has(record.id)) rows.set(record.id, { op: 'delete', id: record.id, model, now })
    for (const [id, row] of coming) {
      rows.set(id, row)
      partly.set(
        id,
        row.lost.map((path) => skip('target_deleted', path)),
      )
    }
    const all = records.flatMap(({ id }) => rows.get(id) ?? [])
    const renamed = new Set(roots.renamed.map(({ id }) => id).filter((id) => rows.has(id)))
    const keyed = await withKeys(all, { ...keysAsked, renamed })
    if (keyed.refused.length === 0)
      return { keyed, skipped: new Map([...partly, ...stays]), staying: new Set(stays.keys()) }
    for (const refused of keyed.refused) {
      stays.set(refused.id, skipsOf(refused))
      willCome.delete(refused.id)
      coming.delete(refused.id)
    }
    first = back
    await breathe()
  }
}
