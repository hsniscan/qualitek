/**
 * A field that is added to a group of a table's records and stands in every item of it (decision 0031, "6b-5'in tarifi"):
 * its type, its list, its name and who gets it are those of a column that is added. Pure, like planAddColumn.
 */
import { accessModel, GROUP_ITEM, setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, keys, str, strings } from '@qualitek/definition/json'
import { inOneLine, labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import { compileAccess } from '../access/index.ts'
import type { AccessPerson } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable, TableColumn } from '../access/view-compile.ts'
import { entryName, groupColumns, optionsOf } from '../access/view-columns.ts'
import type { OpenColumn, WithoutPlace } from './column.ts'
import type { AddedEffect } from './effect.ts'
import type { TablePatch } from './finish.ts'
import { looks, namesIn, takenIn } from './names.ts'
import type { Opening } from './open.ts'
import { inlineTable } from './places.ts'
import { checkIds, fieldNode, givenTo, listProblem, MAX_COLUMNS } from './plan.ts'
import type { NewIds } from './plan.ts'
import { invalid, refused } from './refusal.ts'
import type { Refused } from './refusal.ts'

export interface GroupOf {
  /** A table whose own list names the group. */
  readonly view: string
  readonly group: string
}
export interface AddGroupField extends GroupOf {
  readonly column: WithoutPlace
  /** As of AddColumn. */
  readonly open?: readonly OpenColumn[]
}

export interface GroupFacts {
  readonly ok: true
  readonly recordType: string
  readonly label: Label
  /** What the field would stand in, in their order. */
  readonly items: readonly Label[]
  readonly isOpen: boolean
}

export interface GroupFieldEffect extends AddedEffect {
  readonly kind: 'group_field'
  readonly group: Label
  /** What it is called in each item. */
  readonly names: readonly Label[]
  /** Every table it is a column of. */
  readonly tables: readonly Label[]
}
export interface GroupFieldPlan extends TablePatch {
  readonly recordType: string
  /** The id of the field that is added. */
  readonly field: string
  readonly effect: GroupFieldEffect
  /** For checkOpened under the lock. */
  readonly opening: Opening
}

const groupAt = (definition: JsonObject, type: string, group: string): JsonValue | undefined =>
  get(get(get(get(definition, 'record_types'), type), 'field_groups'), group)

/**
 * Whether people can add a field to the group: not to one the program or a rule writes something in, nor to one of a table
 * whose rows rules read. There the new field would stand in every item, and nothing would fill it in or look at it. The
 * one measure for it.
 */
export function isGroupOpen(definition: JsonObject, type: string, group: string): boolean {
  const model = accessModel(definition)
  const own = model.recordTypes.get(type)?.fields.get(group)
  const fields = get(groupAt(definition, type, group), 'fields')
  const isWorkedOut = [...(own?.inner.values() ?? [])].some(({ engineWritten }) => engineWritten)
  // nobody may write it: it is written all the same
  const isFilled = entries(fields).some(
    ([, field]) => has(field, 'editable_by') && strings(get(field, 'editable_by')).length === 0,
  )
  const leadsIn = (path: string): boolean => {
    const [first = '', part = ''] = path.split('.')
    if (first === GROUP_ITEM) return has(fields, part)
    return model.steps(type, path)?.[0]?.path.split('.')[0] === group
  }
  const isRuled = arr(get(definition, 'rules')).some((rule) => {
    if (get(get(rule, 'lookup'), 'table') === type) return true
    return arr(get(rule, 'do')).some((action) => {
      const task = get(action, 'task')
      const written = [
        ...(get(rule, 'record_type') === type
          ? [str(get(action, 'set')) ?? '', ...keys(get(action, 'row'))]
          : []),
        ...(get(action, 'create') === type ? keys(get(action, 'values')) : []),
        ...(get(task, 'record_type') === type ? keys(get(task, 'values')) : []),
      ]
      return written.some(leadsIn)
    })
  })
  return !isWorkedOut && !isFilled && !isRuled
}

interface Found extends GroupFacts {
  readonly table: CompiledTable
}
function groupOf(
  definition: JsonObject,
  { view, group }: GroupOf,
  compiled: CompiledAccess,
): Found | Refused {
  const table = inlineTable(compiled, view)
  if (table === null) return refused({ code: 'not_found' })
  const { recordType } = table
  const def = groupAt(definition, recordType, group)
  const listed = arr(get(get(get(definition, 'views'), view), 'columns')).map(entryName)
  const isListed = listed.some((one) => one.startsWith('group:') && one.split(':')[1] === group)
  if (def === undefined || !isListed) return invalid('group', 'enum')
  return {
    ...{ ok: true, table, recordType, label: labelOf(def) },
    items: optionsOf(definition, str(get(def, 'repeat_over'))).map(({ label }) => label),
    isOpen: isGroupOpen(definition, recordType, group),
  }
}

/** Refused as planAddGroupField refuses a group it does not know. */
export function groupFacts(
  definition: JsonObject,
  asked: GroupOf,
  compiled: CompiledAccess = compileAccess(definition),
): GroupFacts | Refused {
  const found = groupOf(definition, asked, compiled)
  if (!found.ok) return found
  const { ok, recordType, label, items, isOpen } = found
  return { ok, recordType, label, items, isOpen }
}

/** Behind those that were added before. */
const nextOrder = (fields: JsonValue | undefined): number =>
  Math.max(
    0,
    ...entries(fields).flatMap(([, field]) => {
      const order = get(field, 'order')
      return typeof order === 'number' ? [order] : []
    }),
  ) + 1

const isIn =
  (path: string, type: string) =>
  ({ steps }: TableColumn): boolean =>
    steps.length === 1 && steps[0]?.type === type && steps[0].path === path

/** `ids` and `person`: as of planAddColumn. `compiled`: that of `definition`, where the caller has it. */
export function planAddGroupField(
  definition: JsonObject,
  { view, group, column, open = [] }: AddGroupField,
  ids: NewIds,
  person: AccessPerson,
  compiled: CompiledAccess = compileAccess(definition),
): GroupFieldPlan | Refused {
  const found = groupOf(definition, { view, group }, compiled)
  if (!found.ok) return found
  const { table, recordType, items } = found
  const { field } = ids
  checkIds(definition, recordType, ids)
  if (!found.isOpen) return refused({ code: 'group_not_open' })
  const wrong = listProblem(definition, table, column)
  if (wrong !== null) return wrong

  const fields = get(groupAt(definition, recordType, group), 'fields')
  const label = namesIn(definition, column.label)
  const names = items.map((item) => inOneLine([item, label]))
  const isBeside = entries(fields).some(([, one]) =>
    Object.entries(labelOf(one)).some(
      ([lang, text]) => Object.hasOwn(label, lang) && looks(text) === looks(label[lang] ?? ''),
    ),
  )
  if (isBeside)
    return refused({
      code: 'column_name_taken',
      takenIn: { kind: 'table', label: table.label },
    })
  for (const name of names) {
    const taken = takenIn(definition, compiled, { type: recordType, label: name, view })
    if (taken !== null) return refused({ code: 'column_name_taken', takenIn: taken })
  }

  const { node, own } = fieldNode(definition, table, column, ids)
  const at = ['record_types', recordType, 'field_groups', group, 'fields', field]
  const added = setIn(definition, at, { ...node, order: nextOrder(fields) })
  const listed = own === null ? added : setIn(added, ['option_lists', ids.list], own)
  // the items of the group this table has columns of
  const shown = new Set(
    table.columns.flatMap(({ steps: [step, ...rest] }) =>
      rest.length === 0 && step?.path.split('.')[0] === group ? (step.item ?? []) : [],
    ),
  )
  const paths = groupColumns(listed, recordType, group, null, null).filter(
    ({ step }) => step?.path === `${group}.${field}` && shown.has(step.item ?? ''),
  )
  const filters = strings(get(get(get(definition, 'views'), view), 'filters'))
  const without = setIn(
    listed,
    ['views', view, 'filters'],
    [...filters, ...paths.map(({ path }) => path)],
  )
  // as the lists of the roles name it
  const path = `${group}.${field}`
  const done = givenTo(
    definition,
    without,
    { table, at: { type: recordType, field: path }, open },
    person,
  )
  if (!done.ok) return done
  const tables = [...done.compiled.tables.values()].filter(({ columns }) =>
    columns.some(isIn(path, recordType)),
  )
  if (tables.some(({ columns }) => columns.length > MAX_COLUMNS))
    return refused({ code: 'table_full', limit: MAX_COLUMNS })
  const { patch, inverse, opening } = done
  return {
    ...{ ok: true, patch, inverse, definition: done.definition, recordType, field, opening },
    effect: {
      ...done.effect,
      ...{ kind: 'group_field', group: found.label, names },
      tables: tables.map((one) => one.label),
    },
  }
}
