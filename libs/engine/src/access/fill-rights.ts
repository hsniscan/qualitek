/**
 * Who may put the rules of a table to the records that stand, be told how many those are, and undo it (decision 0030
 * §5, "Uygulama hakkı"): whoever may write a rule, sees the whole table with all the rules read of it, and may change
 * every record they are for. This is the only place that says so. Whoever may not is told nothing, not even that there
 * is something to put to them: a number would tell a company of the records of another one.
 */
import type { Fill } from '../records/model/fills.ts'
import type { CompiledRecords } from '../records/model/types.ts'
import type { RecordGrant } from './grant.ts'
import type { Access } from './types.ts'

/** Record type -> the rules that are put to its records, in the order of the definition. */
export type StandingFills = ReadonlyMap<string, readonly Fill[]>
type Models = Pick<CompiledRecords, 'types' | 'fills'>

/** What the rules read of a row of their table. */
const readOfRule = ({ criteria, pairs }: Fill): readonly string[] => [
  ...criteria.flatMap((one) =>
    'same' in one
      ? [one.same.field.path]
      : 'in' in one
        ? [one.in.field.path]
        : [one.from, one.to].flatMap((end) => end?.field.path ?? []),
  ),
  ...pairs.flatMap(({ parts }) => parts.map(({ from }) => from.field.path)),
]

const writtenBy = ({ pairs }: Fill): readonly string[] =>
  pairs.flatMap(({ parts }) => parts.map(({ field }) => field.path))

/** What they read and write of a record. */
const usedOfRecord = (fill: Fill): readonly string[] => [
  ...fill.criteria.map(({ of }) => of.field.path),
  ...writtenBy(fill),
]

/** Whether the person sees these fields on every record of the project. */
function seesEverywhere(read: RecordGrant<'read'> | null, paths: readonly string[]): boolean {
  const everywhere = (read?.permits ?? []).filter(({ reach }) => reach === 'all')
  const seen = new Set(everywhere.flatMap(({ visible }) => [...visible]))
  return everywhere.length > 0 && paths.every((path) => seen.has(path))
}

const fillsOf = (
  { fills }: Models,
  table: string,
  isAsked: (fill: Fill) => boolean = () => true,
): StandingFills =>
  new Map(
    [...fills].flatMap(([type, all]): [string, readonly Fill[]][] => {
      const own = all.filter((fill) => fill.table === table && isAsked(fill))
      return own.length === 0 ? [] : [[type, own]]
    }),
  )
const bulkOf = (models: Models, table: string): StandingFills =>
  fillsOf(models, table, ({ bulk }) => bulk)

function mayPut(access: Access, models: Models, table: string, fills: StandingFills): boolean {
  const mayWriteRules =
    access.record(table, 'create') !== null || access.record(table, 'update') !== null
  if (fills.size === 0 || !mayWriteRules) return false
  const read = [...fills.values()].flat().flatMap(readOfRule)
  if (!seesEverywhere(access.record(table, 'read'), read)) return false
  // one of the types is not enough: that nothing is said of the others would say that there are some
  return [...fills].every(
    ([type, own]) =>
      models.types.get(type)?.ready === true &&
      access.record(type, 'update')?.permits.some(({ reach }) => reach === 'all') === true &&
      seesEverywhere(access.record(type, 'read'), own.flatMap(usedOfRecord)),
  )
}

/** Null: there is nothing to put to them, or this person may not. */
export function standingFills(access: Access, models: Models, table: string): StandingFills | null {
  const fills = bulkOf(models, table)
  return mayPut(access, models, table, fills) ? fills : null
}

/**
 * Whether the person may undo what only the rules of this table have written into a record, and undo that again
 * (decision 0030 §6). A table of which nothing is put to the records that stand asks for the same with all its rules.
 */
export function mayUndoFills(access: Access, models: Models, table: string): boolean {
  const bulk = bulkOf(models, table)
  return mayPut(access, models, table, bulk.size > 0 ? bulk : fillsOf(models, table))
}

/** 'type path' of what the rules write and this person may not undo where only they have written. */
export function shutToRules(access: Access, models: Models): readonly string[] {
  const all = [...models.fills].flatMap(([type, fills]) => fills.map((fill) => ({ type, fill })))
  const tables = new Set(all.map(({ fill }) => fill.table))
  const shut = new Set([...tables].filter((one) => !mayUndoFills(access, models, one)))
  return all.flatMap(({ type, fill }) =>
    shut.has(fill.table) ? writtenBy(fill).map((path) => `${type} ${path}`) : [],
  )
}
