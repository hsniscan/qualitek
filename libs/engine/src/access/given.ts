/**
 * What a linked record gives to a new row (decision 0024 §5.1): which of its fields goes where, as the tables of the
 * definition say it (`new_row`), and only what the person sees there and may write here. Of anything else nothing says
 * that it is: the table and the answers are those of a definition that never named it.
 */
import { cellRights } from './cell-write.ts'
import type { Writer } from './cell-write.ts'
import type { Access } from './types.ts'

export interface Given {
  /** The column of the row. */
  readonly path: string
  /** The field of the linked record. */
  readonly from: string
}

/** `link`: the path of the column that links the record. */
export function givenBy(access: Access, writer: Writer, link: string): readonly Given[] {
  const { compiled } = access
  const [step] = compiled.steps(writer.model.id, link) ?? []
  const field = step === undefined ? undefined : writer.model.fields.get(step.path)
  const target = field?.type === 'link' ? access.record(field.to, 'read') : null
  if (target === null) return []
  const isTold = (from: string): boolean => target.permits.some(({ visible }) => visible.has(from))
  const isGiven = (path: string): boolean =>
    cellRights(writer, compiled.steps(writer.model.id, path) ?? []).create
  return [...compiled.tables.values()]
    .filter(({ recordType }) => recordType === writer.model.id)
    .flatMap(({ newRow }) => newRow.carry.filter(({ path }) => path === link))
    .flatMap(({ gives }) => gives)
    .filter(({ path, from }) => isTold(from) && isGiven(path))
}
