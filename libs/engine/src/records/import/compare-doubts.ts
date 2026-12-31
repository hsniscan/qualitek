/**
 * What is doubtful of the record a row of a file would leave (decision 0034 §4c): the cells of the row over what stands.
 * Only of what the row names: a doubt about fields the file has no column for is not one of the file. Pure.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { Clock } from '../model/clock.ts'
import { doubtsOf } from '../model/doubts.ts'
import type { Doubted } from '../model/doubts.ts'
import { ownField } from '../model/paths.ts'
import type { RecordModel } from '../model/types.ts'
import type { Standing } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import { saidBy, seesPath } from './compare-cells.ts'
import type { FileRow } from './compare-rows.ts'

/** `data` with a value at a path; links are asked by no rule. */
function withValue(
  model: RecordModel,
  data: JsonObject,
  path: string,
  value: JsonValue,
): JsonObject {
  const found = ownField(model, path)
  if (found === null || found.field.type === 'link') return data
  const [head = '', part = ''] = found.field.path.split('.')
  if (found.item === null) return { ...data, [head]: value }
  const items = isObject(data[head]) ? data[head] : {}
  const parts = isObject(items[found.item]) ? items[found.item] : {}
  return {
    ...data,
    [head]: { ...items, [found.item]: { ...(parts as JsonObject), [part]: value } },
  }
}

/** `cells`: what the row would change of `standing`. */
export interface Changing {
  readonly standing: Standing
  readonly cells: readonly { readonly path: string; readonly next: object | null }[]
}

/** `changing` null: the row is a new record. */
export function doubtsOfRow(
  { access, models }: RecordWriter,
  model: RecordModel,
  row: FileRow,
  clock: Clock,
  changing: Changing | null,
): readonly Doubted[] {
  const doubts = (models.doubts.get(model.id) ?? []).filter(({ asks }) =>
    asks.some(({ path }) => row.cells.has(path)),
  )
  if (doubts.length === 0) return []
  const values =
    changing === null
      ? [...row.cells].flatMap(([path, cell]) => {
          const said = saidBy(model, row, path, cell, undefined)
          return said.is === 'value' ? [[path, said.value] as const] : []
        })
      : changing.cells.flatMap(({ path, next }) =>
          next !== null && 'value' in next ? [[path, next.value as JsonValue] as const] : [],
        )
  const data = values.reduce(
    (all, [path, value]) => withValue(model, all, path, value),
    changing?.standing.data ?? {},
  )
  const shows = changing?.standing.view.shows ?? ((path) => seesPath(access, model.id, path))
  return doubtsOf(doubts, { data, shows, clock })
}
