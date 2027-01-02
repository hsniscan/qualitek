/**
 * Why the writer would refuse a record its new number (decision 0035 §5): what it points to, and what points to it, has to
 * stand on the same (write/agree.ts). Asked before the person is offered to change the number.
 */
import type { ScopedDb } from '@qualitek/db/query'
import { baseOf, singleFields } from '../model/ground.ts'
import { shortKey } from '../model/key.ts'
import type { RecordModel } from '../model/types.ts'
import { bareName } from '../read/names.ts'
import { mismatches } from '../write/agree.ts'
import { readBeside } from '../write/chain.ts'
import { knownRecords } from '../write/facts.ts'
import type { StandingLink } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { OwnFound } from './compare-own.ts'
import type { FileRow, Opened } from './compare-rows.ts'
import type { CompareAnswer } from './contract.ts'

interface Changed {
  /** As a change of its record. */
  readonly row: FileRow
  readonly own: OwnFound
}

/** In the order of the rows; empty: nothing speaks against it. */
export async function misfitsOf(
  tx: ScopedDb,
  writer: RecordWriter,
  model: RecordModel,
  rows: readonly Changed[],
  opened: ReadonlyMap<string, Opened>,
): Promise<readonly CompareAnswer['kept'][]> {
  const { types } = writer.models
  const fields = singleFields(model)
  const base = baseOf(model)
  const changed = rows.map(({ row, own: { standing } }) => {
    const now = new Map<string, StandingLink>()
    for (const link of standing.links ?? []) if (!now.has(link.field)) now.set(link.field, link)
    // one that another link stood in for is not written (compare-cells.ts)
    const isWritten = (field: string): boolean => row.cells.has(field) && !row.stoodIn.has(field)
    const links = fields.flatMap(({ field, to }) => {
      const target = (isWritten(field) ? row.links.get(field) : null) ?? now.get(field)?.target
      return target === undefined ? [] : [{ field, to, target }]
    })
    const isChanged = (field: string): boolean =>
      links.find((link) => link.field === field)?.target !== now.get(field)?.target
    return { row, standing, now, links, isChanged }
  })
  const moved = changed.filter(({ isChanged }) => fields.some(({ field }) => isChanged(field)))
  if (moved.length === 0) return rows.map(() => [])
  const targets = moved.flatMap(({ links }) => links.map(({ target }) => target))
  const known = await knownRecords(tx, writer, [...new Set(targets)])
  const standsOn = (id: string): string | null => {
    const one = opened.get(id)
    const on = one === undefined ? null : one.parts[baseOf(types.get(one.type))?.field ?? '']
    return known.get(id)?.standsOn ?? (typeof on === 'string' ? on : null)
  }
  const regrounded = moved.filter(({ isChanged }) => base !== null && isChanged(base.field))
  // where there are too many the writer says it
  const users = Map.groupBy(
    (await readBeside(
      tx,
      writer,
      regrounded.map(({ standing: { id } }) => ({ id, type: model.id })),
    )) ?? [],
    ({ target }) => target,
  )
  return changed.map(({ row, standing, now, links, isChanged }) => {
    const wrong = mismatches({ links, isChanged, modelOf: (type) => types.get(type), standsOn })
    const ground = links.find(({ field }) => field === base?.field)?.target
    const isLeft =
      base !== null &&
      isChanged(base.field) &&
      (users.get(standing.id) ?? []).some(
        ({ beside }) => beside.length > 0 && ground !== undefined && !beside.includes(ground),
      )
    if (wrong.length === 0 && !isLeft) return []
    const told = [...new Set(wrong.map(({ path }) => path))].flatMap((path) => {
      const link = now.get(path)
      const isTold = link?.isSeen === true && standing.view.shows(path) && !isChanged(path)
      if (!isTold) return []
      const beside = [...now.values()].filter((one) => one !== link && one.isSeen)
      const heads = beside.map(({ targetKey }) => targetKey)
      return [{ path, text: bareName(shortKey(link.targetKey, heads)) }]
    })
    if (told.length > 0) return told
    // of what the person does not see, or of the record that points here, nothing is said but that it is in the way
    const own = fields.map(({ field }) => field).filter((path) => isChanged(path))
    const path = base !== null && isChanged(base.field) ? base.field : own[0]
    const cell = path === undefined ? undefined : row.cells.get(path)
    return path === undefined ? [] : [{ path, text: cell && 'ref' in cell ? cell.ref : '' }]
  })
}
