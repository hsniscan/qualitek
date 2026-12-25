/**
 * Who may put the rules of a table to the records that stand, be told how many those are, and undo it (decision 0030
 * §5, "Uygulama hakkı"): whoever may write a rule, sees the whole table with all the rules read of it, and may change
 * every record they are for. This is the only place that says so. Whoever may not is told nothing, not even that there
 * is something to put to them: a number would tell a company of the records of another one.
 */
import type { Fill } from '../records/model/fills.ts'
import type { CompiledRecords } from '../records/model/types.ts'
import type { RecordGrant } from './grant.ts'
import type { Access, Permit } from './types.ts'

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

/** What the person is given on every record of the project. */
const wholeOf = (grant: RecordGrant<'read' | 'update'> | null): readonly Permit[] =>
  (grant?.permits ?? []).filter(({ reach }) => reach === 'all')

/** The fields the person sees on every record of the project. */
const seenEverywhere = (read: RecordGrant<'read'> | null): ReadonlySet<string> =>
  new Set(wholeOf(read).flatMap(({ visible }) => [...visible]))

function seesEverywhere(read: RecordGrant<'read'> | null, paths: readonly string[]): boolean {
  const seen = seenEverywhere(read)
  return wholeOf(read).length > 0 && paths.every((path) => seen.has(path))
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
      wholeOf(access.record(type, 'update')).length > 0 &&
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
 * (decision 0030 §6), as long as the definition has them. A table of which nothing is put to the records that stand
 * asks for the same with all its rules.
 */
function mayUndoFills(access: Access, models: Models, table: string): boolean {
  const bulk = bulkOf(models, table)
  return mayPut(access, models, table, bulk.size > 0 ? bulk : fillsOf(models, table))
}

/**
 * Which fields the person may change on every record of the type, as if by hand: of a rule that is no more nobody is
 * left who keeps it. What no role writes (the number of the row a value came from) only has to be seen.
 */
function changedEverywhere(access: Access, type: string): (path: string) => boolean {
  const seen = seenEverywhere(access.record(type, 'read'))
  const own = wholeOf(access.record(type, 'update'))
  const roles = [...access.compiled.roles.values()].flatMap((role) => role?.records.get(type) ?? [])
  const isIn =
    (path: string) =>
    ({ writable }: Pick<Permit, 'writable'>): boolean =>
      writable.has(path)
  return (path) => seen.has(path) && (own.some(isIn(path)) || !roles.some(isIn(path)))
}

/** What the person may undo where only rules have written into a record. */
export interface RuledUndo {
  /** The types of which they may change every record; of the others they undo nothing. */
  readonly types: ReadonlySet<string>
  /** 'type path' of what they may not undo of these; of a field that has gone as well nothing goes back. */
  readonly shut: ReadonlySet<string>
}

/**
 * The only place that says so: the list of operations and the undoing itself both ask here. What a rule of today writes
 * is for whoever may put the rules of its table to the records; the rest, whose rule has gone since, for whoever may
 * write it on every record.
 */
export function ruledUndo(access: Access, models: Models): RuledUndo {
  const byPlace = Map.groupBy(
    [...models.fills].flatMap(([type, fills]) =>
      fills.flatMap((fill) =>
        writtenBy(fill).map((path) => ({ key: `${type} ${path}`, table: fill.table })),
      ),
    ),
    ({ key }) => key,
  )
  const tables = new Set([...byPlace.values()].flat().map(({ table }) => table))
  const open = new Set([...tables].filter((table) => mayUndoFills(access, models, table)))
  const types = [...access.compiled.types].filter(
    ([type]) => wholeOf(access.record(type, 'update')).length > 0,
  )
  const shut = types.flatMap(([type, { allPaths }]) => {
    const mayChange = changedEverywhere(access, type)
    return [...allPaths].flatMap((path) => {
      const key = `${type} ${path}`
      const may = byPlace.get(key)?.every(({ table }) => open.has(table)) ?? mayChange(path)
      return may ? [] : [key]
    })
  })
  return { types: new Set(types.map(([type]) => type)), shut: new Set(shut) }
}

/** Of one record: `paths` are those the operation has changed in it. */
export const mayUndoRuled = (
  { types, shut }: RuledUndo,
  type: string,
  paths: readonly string[],
): boolean => types.has(type) && !paths.some((path) => shut.has(`${type} ${path}`))
