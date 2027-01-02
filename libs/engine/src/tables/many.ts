/**
 * Several columns added to a table at once (decision 0036 §4): each is a version of its own, as a single one is, and only
 * the last of them is validated and has its rights worked out, for thirty validations would keep the server busy for
 * seconds. One that was taken away under the same name and of the same kind comes back instead, closed to every role
 * outside the house. Pure, like planAddColumn.
 */
import { definitionPatch, PARTY_KINDS, setIn } from '@qualitek/definition'
import type { ArchivedField, DefinitionPatch, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, str } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import { compileAccess } from '../access/index.ts'
import type { AccessPerson } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable } from '../access/view-compile.ts'
import { roleVersion } from '../roles/rights.ts'
import type { RoleVersion } from '../roles/rights.ts'
import { archivedIn } from './archived.ts'
import { MAX_OPTIONS, parseGroupField } from './column.ts'
import type { ColumnRight, WithoutPlace } from './column.ts'
import { addedEffect } from './effect.ts'
import type { AddedEffect, NamedRole } from './effect.ts'
import { finish } from './finish.ts'
import { looks, takenBeside } from './names.ts'
import type { FieldOf, TakenIn } from './names.ts'
import { mayOpen, withRoles } from './open.ts'
import type { Opened, Opening } from './open.ts'
import { isOutsideKind, isOutsideRole } from './outside-role.ts'
import { inlineTable, placesOf } from './places.ts'
import { checkIds, listProblem, MAX_COLUMNS, withColumn } from './plan.ts'
import type { NewIds } from './plan.ts'
import { newRecordProblems } from './record-problems.ts'
import { invalid, refused } from './refusal.ts'
import type { Refused } from './refusal.ts'
import { broughtBack } from './restore.ts'

/** In one request. */
export const MAX_ADDED = 30

/** Why one of the columns is refused; then none is added. `at`: which of them, from 0. */
export type ColumnProblem = { readonly at: number } & (
  | { readonly code: 'column_name_taken'; readonly takenIn: TakenIn }
  /** Another one of the same request looks the same. */
  | { readonly code: 'column_name_twice' }
  /** One of this name was taken away, and is of another kind: another name has to be chosen. */
  | { readonly code: 'column_kind_differs'; readonly archived: ArchivedKind }
  | { readonly code: 'validation_failed'; readonly field: string; readonly rule: string }
)
export interface ArchivedKind {
  readonly label: Label
  readonly type: string
  readonly unit?: string
  readonly decimals?: number
}
export interface ColumnsRefused {
  readonly ok: false
  readonly code: 'columns_refused'
  readonly columns: readonly ColumnProblem[]
}
const refusedColumns = (columns: readonly ColumnProblem[]): ColumnsRefused => ({
  ok: false,
  code: 'columns_refused',
  columns,
})

/** The columns of a request body, each as a field of a group is asked for: they have no place to say. */
export function parseNewColumns(
  input: JsonValue,
): { readonly ok: true; readonly columns: readonly WithoutPlace[] } | Refused | ColumnsRefused {
  if (!Array.isArray(input)) return invalid('columns', 'type')
  if (input.length === 0) return invalid('columns', 'minItems')
  if (input.length > MAX_ADDED) return invalid('columns', 'maxItems')
  const columns: WithoutPlace[] = []
  const problems: ColumnProblem[] = []
  for (const [at, one] of arr(input).entries()) {
    const parsed = parseGroupField(one)
    if (parsed.ok) columns.push(parsed.column)
    else if (parsed.code === 'validation_failed')
      for (const { at: field, rule } of parsed.problems.slice(0, MAX_OPTIONS))
        problems.push({ at, code: 'validation_failed', field, rule })
  }
  return problems.length > 0 ? refusedColumns(problems) : { ok: true, columns }
}

export interface AddColumns {
  readonly view: string
  readonly columns: readonly WithoutPlace[]
  /** Whose roles see the new ones; none of them writes, and no other role outside sees them. */
  readonly open: readonly OutsideGroup[]
  /** The fields of the archive, the one that went last first: of two that fit it comes back. */
  readonly lastGone: readonly string[]
}

/** One version of the definition, made from the one before it. */
export interface ColumnStep {
  readonly field: string
  readonly isRestored: boolean
  readonly patch: DefinitionPatch
  readonly definition: JsonObject
}
export interface ColumnsEffect extends Omit<AddedEffect, 'outside'> {
  readonly kind: 'many'
  /** In the order they were asked for. */
  readonly columns: readonly {
    readonly label: Label
    /** The field that comes back; null: a new one. */
    readonly restores: string | null
  }[]
  /** Who can be let see the new ones; empty: there is nothing to choose. */
  readonly groups: readonly OpenableGroup[]
}
export interface ColumnsPlan {
  readonly ok: true
  readonly recordType: string
  readonly steps: readonly ColumnStep[]
  readonly effect: ColumnsEffect
  /** For checkOpened under the lock. */
  readonly opening: Opening
}

// ------------------------------------------------------------------------------------- which comes back
/** Whether it stood in the table itself: one that did not would not be there when it is back. */
const stoodIn = ({ places }: ArchivedField, view: string): boolean =>
  places.some(({ at }) => {
    const last = at.at(-1)
    return at[0] === 'views' && at[1] === view && (last === 'columns' || last === 'fields')
  })

/** Of the same kind: what was written into it means the same as what the file says. */
function isSameKind(definition: JsonObject, field: JsonValue, column: WithoutPlace): boolean {
  if (get(field, 'type') !== column.type) return false
  if (column.type === 'number')
    return get(field, 'unit') === column.unit && get(field, 'decimals') === column.decimals
  if (column.type !== 'choice') return true
  const list = str(get(field, 'options')) ?? ''
  if (column.options === undefined) return list === column.list
  const names = arr(get(get(get(definition, 'option_lists'), list), 'items'))
    .filter((item) => get(item, 'active') !== false)
    .flatMap((item) => Object.values(labelOf(item)).map(looks))
  return column.options.every((name) => names.includes(looks(name)))
}

const kindOfArchived = (field: JsonObject): ArchivedKind => {
  const [unit, decimals] = [str(get(field, 'unit')), get(field, 'decimals')]
  return {
    ...{ label: labelOf(field), type: str(get(field, 'type')) ?? '' },
    ...(unit === undefined ? {} : { unit }),
    ...(typeof decimals === 'number' ? { decimals } : {}),
  }
}

interface Slot {
  readonly at: FieldOf
  readonly column: WithoutPlace
  /** Null: a new column. */
  readonly archived: ArchivedField | null
  readonly ids: NewIds
}

function slotsOf(
  definition: JsonObject,
  table: CompiledTable,
  { view, columns, lastGone }: AddColumns,
  ids: readonly NewIds[],
): { readonly ok: true; readonly slots: readonly Slot[] } | ColumnsRefused {
  const { recordType: type } = table
  const nearness = (field: string): number => {
    const found = lastGone.indexOf(field)
    return found === -1 ? lastGone.length : found
  }
  const gone = Object.entries(archivedIn(definition, type))
    .filter(([, archived]) => stoodIn(archived, view))
    .toSorted(([a], [b]) => nearness(a) - nearness(b))
  const problems: ColumnProblem[] = []
  const slots: Slot[] = []
  const names = columns.map(({ label }) => looks(label))
  for (const [at, column] of columns.entries()) {
    const own = ids[at]
    if (own === undefined) throw new RangeError('an id for every column')
    checkIds(definition, type, own)
    const wrong = listProblem(definition, table, column)
    if (wrong !== null)
      problems.push({ at, code: 'validation_failed', field: 'list', rule: 'enum' })
    const name = names[at] ?? ''
    if (names.indexOf(name) < at) problems.push({ at, code: 'column_name_twice' })
    const isUsed = (field: string): boolean => slots.some((slot) => slot.at.field === field)
    const called = gone.filter(
      ([field, one]) =>
        !isUsed(field) &&
        Object.values(labelOf(one.field as unknown as JsonObject)).some((l) => looks(l) === name),
    )
    const back = called.find(([, one]) =>
      isSameKind(definition, one.field as unknown as JsonObject, column),
    )
    const [other] = called
    if (back === undefined && other !== undefined) {
      const archived = kindOfArchived(other[1].field as unknown as JsonObject)
      problems.push({ at, code: 'column_kind_differs', archived })
    }
    const field = back?.[0] ?? own.field
    slots.push({ at: { type, field }, column, archived: back?.[1] ?? null, ids: own })
  }
  return problems.length > 0 ? refusedColumns(problems) : { ok: true, slots }
}

// ------------------------------------------------------------------------------------- the versions
/** Whatever it was open to before it went: the database lets nobody open it in the version in which it comes back. */
export const closedOutside = (definition: JsonObject, { type, field }: FieldOf): JsonObject =>
  entries(get(definition, 'roles')).reduce((d, [id, role]) => {
    const hidden = arr(get(get(role, 'hidden_fields'), type))
    if (!isOutsideRole(role) || hidden.includes(field)) return d
    return setIn(d, ['roles', id, 'hidden_fields'], {
      ...(get(role, 'hidden_fields') as JsonObject | undefined),
      [type]: [...hidden, field],
    })
  }, definition)

/** One after the other, at the end of the table and in the order of the file; each from the one before. */
function versionsOf(
  definition: JsonObject,
  table: CompiledTable,
  slots: readonly Slot[],
  opened: Opened,
): readonly JsonObject[] {
  let after = placesOf(definition, table).at(-1)?.after ?? ''
  let last = definition
  return slots.map(({ at, column, archived, ids }) => {
    if (archived === null) {
      last = withRoles(withColumn(last, table, { ...column, after }, ids), at, opened)
      after = at.field
    } else last = closedOutside(broughtBack(last, at, archived).definition, at)
    return last
  })
}

/**
 * The companies outside the house by what they are to the project: a role for any of them belongs to no group, for it may
 * be given to somebody of each, and stays closed.
 */
export const OUTSIDE_GROUPS = PARTY_KINDS.filter(isOutsideKind)
export type OutsideGroup = (typeof OUTSIDE_GROUPS)[number]
export interface OpenableGroup {
  readonly group: OutsideGroup
  /** Of its roles those that read the records and that the person can open a column to. */
  readonly roles: readonly NamedRole[]
}

/** The groups somebody can choose, by the two versions that have the field closed and open. */
function groupsOf(
  { at, closed, wide }: Pick<Opening, 'at' | 'closed' | 'wide'>,
  person: AccessPerson,
): readonly OpenableGroup[] {
  const may = mayOpen({ at, closed, wide, opened: new Map() }, person)
  return OUTSIDE_GROUPS.flatMap((group): readonly OpenableGroup[] => {
    const roles = entries(get(wide.definition, 'roles')).flatMap(([role, def]) =>
      get(def, 'party_kind') === group && may.get(role)?.includes('see') === true
        ? [{ role, label: labelOf(def) }]
        : [],
    )
    return roles.length === 0 ? [] : [{ group, roles }]
  })
}

const openToAll = (definition: JsonObject): Opened =>
  new Map(
    entries(get(definition, 'roles')).flatMap(([id, role]) =>
      isOutsideRole(role) ? [[id, 'write'] as const] : [],
    ),
  )
const SEES: ColumnRight = 'see'

/** What the list of columns asks before anything is chosen; null: as `not_found` of planAddColumn. */
export function newColumnsFacts(
  definition: JsonObject,
  view: string,
  ids: NewIds,
  person: AccessPerson,
  compiled: CompiledAccess = compileAccess(definition),
): { readonly room: number; readonly groups: readonly OpenableGroup[] } | null {
  const table = inlineTable(compiled, view)
  if (table === null) return null
  const at = { type: table.recordType, field: ids.field }
  const slots = [{ at, column: { type: 'text', label: 'x' } as const, archived: null, ids }]
  const version = (opened: Opened): RoleVersion =>
    roleVersion(versionsOf(definition, table, slots, opened).at(-1) ?? definition)
  const opening = { at, closed: version(new Map()), wide: version(openToAll(definition)) }
  return {
    room: Math.max(0, MAX_COLUMNS - table.columns.length),
    groups: groupsOf(opening, person),
  }
}

/**
 * `ids`: one pair for every column. `pause`: between the parts that take long, for others to be answered meanwhile.
 * Nothing is added when one is refused.
 */
export async function planAddColumns(
  definition: JsonObject,
  asked: AddColumns,
  ids: readonly NewIds[],
  person: AccessPerson,
  {
    compiled = compileAccess(definition),
    pause = () => Promise.resolve(),
  }: { readonly compiled?: CompiledAccess; readonly pause?: () => Promise<void> } = {},
): Promise<ColumnsPlan | Refused | ColumnsRefused> {
  const table = inlineTable(compiled, asked.view)
  if (table === null) return refused({ code: 'not_found' })
  if (table.columns.length + asked.columns.length > MAX_COLUMNS)
    return refused({ code: 'table_full', limit: MAX_COLUMNS })
  const found = slotsOf(definition, table, asked, ids)
  if (!found.ok) return found
  const all = found.slots
  const added = all.find(({ archived }) => archived === null)
  const at = (added ?? all[0])?.at
  if (at === undefined) return invalid('columns', 'minItems')
  const versions = (opened: Opened): readonly JsonObject[] =>
    versionsOf(definition, table, all, opened)
  const lastOf = (made: readonly JsonObject[]): JsonObject => made.at(-1) ?? definition

  const closed = roleVersion(lastOf(versions(new Map())))
  await pause()
  const wide = roleVersion(lastOf(versions(openToAll(definition))))
  await pause()
  const groups = added === undefined ? [] : groupsOf({ at, closed, wide }, person)
  const chosen = added === undefined ? [] : asked.open
  if (!chosen.every((one) => groups.some(({ group }) => group === one)))
    return invalid('open', 'enum')
  const opened: Opened = new Map(
    groups.flatMap(({ group, roles }) =>
      chosen.includes(group) ? roles.map(({ role }) => [role, SEES] as const) : [],
    ),
  )
  const made = versions(opened)
  await pause()
  const done = finish(definition, lastOf(made))
  if (!done.ok) return done
  await pause()
  const after = opened.size === 0 ? closed : roleVersion(lastOf(made))
  await pause()

  const last = lastOf(made)
  const nameOf = ({ type, field }: FieldOf): Label =>
    labelOf(get(get(get(get(last, 'record_types'), type), 'fields'), field))
  const problems = all.flatMap(({ at: own }, i): readonly ColumnProblem[] => {
    const named = { label: nameOf(own), view: asked.view }
    const taken = takenBeside(last, after.compiled, own, named)
    return taken === null ? [] : [{ at: i, code: 'column_name_taken', takenIn: taken }]
  })
  if (problems.length > 0) return refusedColumns(problems)
  const wrong = newRecordProblems(definition, last)
  if (wrong.length > 0) return refused({ code: 'column_rejected', problems: wrong })

  const {
    table: named,
    sees,
    writes,
    hidden,
    isRuleTable,
  } = addedEffect(last, {
    ...{ table, field: at.field, compiled: after.compiled },
    mayOf: () => [],
  })
  const steps = made.map((next, i): ColumnStep => ({
    field: all[i]?.at.field ?? '',
    isRestored: all[i]?.archived != null,
    patch: definitionPatch(made[i - 1] ?? definition, next, { order: 'any' }),
    definition: next,
  }))
  return {
    ...{ ok: true, recordType: table.recordType, steps },
    opening: { at, opened, closed, wide },
    effect: {
      ...{ kind: 'many', table: named, sees, writes, hidden, isRuleTable, groups },
      columns: all.map(({ at: own, archived }) => ({
        label: nameOf(own),
        restores: archived === null ? null : own.field,
      })),
    },
  }
}
