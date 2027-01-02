/**
 * Which values of a file the person who brings it back sees whole (decision 0035 §4). The key of a field lets its holder
 * try out what stood in the cell, also of a column that was taken out of the file: so it is given for what they see on
 * that very record and for nothing else. A cell with something in it they are not told of, a linked record or a person of
 * another company, counts as closed.
 */
import type { ScopedDb } from '@qualitek/db/query'
import type { AccessStep } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { RecordGrant } from '../../access/grant.ts'
import type { LinkCell } from '../../access/project.ts'
import type { Access, CompiledField } from '../../access/types.ts'
import { areShown } from '../read/list-records.ts'
import type { RecordReader } from '../read/load.ts'
import { readRecords } from '../read/read-records.ts'

type Values = Readonly<Record<string, unknown>>

/** Somebody of another company, who is told as that alone (access/actor.ts). */
const isOther = (value: unknown): boolean =>
  Array.isArray(value) ? value.some(isOther) : isObject(value) && value['other'] === true

/** Every part of it is there: one that is closed is left out without a word. */
const hasAll = ({ inner }: CompiledField, parts: unknown): boolean =>
  isObject(parts) &&
  [...inner.keys()].every((name) => Object.hasOwn(parts, name) && !isOther(parts[name]))

function isWholeLink(
  access: Access,
  field: CompiledField,
  cell: LinkCell,
  [{ index }, ...rest]: readonly [AccessStep, ...AccessStep[]],
): boolean {
  const isHidden =
    index === null || cell.hiddenSlots === undefined
      ? cell.hasHidden
      : cell.hiddenSlots.includes(index)
  if (isHidden) return false
  const items = cell.items.filter(
    ({ slot }) => index === null || slot === undefined || slot === index,
  )
  return items.every(
    ({ values, through }) =>
      (through === undefined || hasAll(field, through)) &&
      (rest.length === 0 || (values !== undefined && isWhole(access, values, rest))),
  )
}

/** Whether all that stands at the end of the path is in the values. */
function isWhole(access: Access, values: Values, steps: readonly AccessStep[]): boolean {
  const [step, ...rest] = steps
  if (step === undefined) return false
  const [name = '', part] = step.path.split('.')
  const field = access.compiled.types.get(step.type)?.fields.get(name)
  if (field === undefined || !Object.hasOwn(values, name)) return false
  const value = values[name]
  if (value === null) return true
  switch (field.kind) {
    case 'value':
      return !isOther(value)
    case 'link':
      return isWholeLink(access, field, value as LinkCell, [step, ...rest])
    case 'table':
      return (
        Array.isArray(value) &&
        value.every((row: unknown) => isObject(row) && hasAll(field, row['values']))
      )
    case 'group': {
      const item = isObject(value) && step.item !== null ? value[step.item] : undefined
      return (
        isObject(item) && part !== undefined && Object.hasOwn(item, part) && !isOther(item[part])
      )
    }
  }
}

export interface SeenPaths {
  /** In the order that was asked; null: closed to the person on every record, or not there. */
  readonly paths: readonly (string | null)[]
  /** By the id of each record the person sees: whether they see the whole value of each path on it. */
  readonly records: ReadonlyMap<string, readonly boolean[]>
}

export async function seenPaths(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  { ids, paths }: { readonly ids: readonly string[]; readonly paths: readonly string[] },
): Promise<SeenPaths> {
  const { access } = reader
  const isShown = paths.map((path) => areShown(reader, grant, [path]))
  const shown = paths.filter((_, n) => isShown[n])
  const steps = paths.map((path, n) =>
    isShown[n] === true ? (access.compiled.steps(grant.type, path) ?? []) : [],
  )
  const records = await readRecords(tx, reader, grant, ids, shown)
  return {
    paths: paths.map((path, n) => (isShown[n] === true ? path : null)),
    records: new Map(
      records.map(({ id, values }) => [id, steps.map((own) => isWhole(access, values, own))]),
    ),
  }
}
