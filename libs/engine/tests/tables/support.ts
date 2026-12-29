/** What the tests of added columns share: a valid made-up table that is typed into, and everything a person is told. */
import { validateDefinition } from '@qualitek/definition'
import type { ArchivedField, JsonObject } from '@qualitek/definition'
import { get, keys } from '@qualitek/definition/json'
import { expect } from 'vitest'
import { describedBy } from '../../src/access/describe.ts'
import { createProjector } from '../../src/access/project.ts'
import { rowMarks } from '../../src/access/row-marks.ts'
import { cardDesign, cardOf } from '../../src/cards/index.ts'
import {
  checkCreate,
  checkUpdate,
  compileAccess,
  compileRecords,
  effectiveAccess,
  formDefinition,
  menuOf,
  planAddColumn,
  planArchiveColumn,
  planRestoreColumn,
  RECORD_ACTIONS,
  viewDefinition,
} from '../../src/index.ts'
import type {
  Access,
  AccessPerson,
  ColumnPlan,
  CompiledRecords,
  NewColumn,
  NewIds,
  OpenColumn,
  Permit,
} from '../../src/index.ts'
import { ENTRY, JOINT_VIEW, RECORDS } from '../entry-fixture.ts'
import { change, person, role, US, writeTarget } from '../support.ts'
import { named } from '../view-fixture.ts'

export const FIELD = 'field_0123456789ab'
export const OTHER_FIELD = 'field_ba9876543210'
/** The two ids of a column that is added; the list is called as the field is. */
export const idsOf = (field: string): NewIds => ({ field, list: field.replace('field_', 'list_') })
export const LIST = idsOf(FIELD).list

export const OWNER = person([], {
  ...{ accountOwner: true, isMember: false, partyId: null, people: 'owner' },
})
/** Somebody who may add a column but does not own the account. */
export const MANAGER = role({
  ...{ label: named('manager'), party_kind: 'main_contractor', records: RECORDS },
  ...{ definition: 'edit', manage_users: true },
})

/** The joints of the tests of a cell, as far as today's validator takes them. */
export const JOINTS: JsonObject = change(
  ENTRY,
  { at: ['views', 'joints', 'new_row'], set: { ...JOINT_VIEW.new_row, carry: ['zone'] } },
  { at: ['views', 'joints', 'filters'], set: ['zone'] },
  { at: ['roles', 'own_writer'], remove: true },
  { at: ['roles', 'helper'], remove: true },
)

export const COLUMN: NewColumn = { type: 'text', label: 'Paint', after: 'zone' }

/** The definition with `field` in the archive of the type, and in no other place: as after it was taken away. */
export const withArchived = (
  definition: JsonObject,
  type: string,
  field: string,
  archived: ArchivedField,
): JsonObject => {
  const others = get(get(get(definition, 'record_types'), type), 'archived_fields')
  const all = { ...(others as object | undefined), [field]: archived }
  return change(definition, { at: ['record_types', type, 'archived_fields'], set: all })
}

/** The plan, where there is to be one. */
export function added(
  definition: JsonObject,
  {
    view = 'joints',
    field = FIELD,
    open = [],
    by = OWNER,
    ...column
  }: Partial<NewColumn> & {
    readonly view?: string
    readonly field?: string
    readonly open?: readonly OpenColumn[]
    readonly by?: AccessPerson
  } = {},
): ColumnPlan {
  const asked = { ...COLUMN, ...column } as NewColumn
  const plan = planAddColumn(definition, { view, column: asked, open }, idsOf(field), by)
  if (!plan.ok)
    throw new Error(
      [JSON.stringify(plan), ...validateDefinition(definition).map(({ message }) => message)].join(
        '\n',
      ),
    )
  return plan
}

/** The definition without the column and with it again, where that is to be possible. */
export function gone(definition: JsonObject, field: string, view = 'joints'): JsonObject {
  const plan = planArchiveColumn(definition, { view, field })
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  return plan.definition
}
export function returned(definition: JsonObject, field: string, view = 'joints'): JsonObject {
  const plan = planRestoreColumn(definition, { view, field })
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  return plan.definition
}

/** Written the same but for what says nothing: the order of keys, and that in the field lists of a role. */
export function expectSameDefinition(is: JsonObject, was: JsonObject, at = ''): void {
  const LISTS = ['hidden_fields', 'readonly_fields', 'visible_fields']
  const settled = ({ roles, ...rest }: JsonObject): unknown => ({
    ...rest,
    roles: Object.fromEntries(
      Object.entries(roles as Record<string, Record<string, unknown>>).map(([id, role]) => [
        id,
        Object.fromEntries(
          Object.entries(role).map(([key, value]) => [
            key,
            LISTS.includes(key)
              ? Object.fromEntries(
                  Object.entries(value as Record<string, string[]>).map(([type, list]) => [
                    type,
                    list.toSorted(),
                  ]),
                )
              : value,
          ]),
        ),
      ]),
    ),
  })
  expect(settled(is), at).toEqual(settled(was))
}

export const accessOf = (definition: JsonObject, ...roles: string[]): Access =>
  effectiveAccess(compileAccess(definition), person(roles))

const permits = (all: readonly Permit[] | undefined): unknown =>
  all?.map(({ visible, writable, ...permit }) => ({
    ...permit,
    visible: [...visible].sort(),
    writable: [...writable].sort(),
  }))

export interface Compiled {
  readonly definition: JsonObject
  readonly access: ReturnType<typeof compileAccess>
  readonly models: CompiledRecords
}
export const compiled = (definition: JsonObject): Compiled => ({
  definition,
  access: compileAccess(definition),
  models: compileRecords(definition),
})

/**
 * All that is said to a person because of the definition, in one text: the menu, every table and form, what the rights
 * are, and what comes of a record of `type` that has `values`, when it is read and when it is written.
 */
export function everythingToldTo(
  { definition, access: of, models }: Compiled,
  roles: readonly string[],
  type: string,
  values: Readonly<Record<string, unknown>>,
): string {
  const access = effectiveAccess(of, person(roles))
  const types = keys(get(definition, 'record_types'))
  const views = keys(get(definition, 'views'))
  const read = access.record(type, 'read')
  const row = { id: 'r-1', version: 3, key: 'K-1', values }
  const marks = (read?.permits ?? []).map(() => true as const)
  const parties = { owner: US, second: null, creator: US, assigned: true }
  const history = Object.keys(values).map((field) => ({
    place: { at: 'field', field } as const,
    path: field,
    slots: [],
  }))
  // a field stands on the card of its own type, and by a link on that of another: each design compiles a card anew
  const isNear = (one: string): boolean =>
    one === type || JSON.stringify(get(get(definition, 'record_types'), one)).includes(`"${type}"`)
  return JSON.stringify({
    menu: menuOf(access, []),
    views: views.map((id) => [
      viewDefinition(access, id, { models })?.view,
      viewDefinition(access, id)?.view,
    ]),
    forms: types.map((one) => formDefinition(access, models, one)),
    chosen: types.map((one) => describedBy(access, one)),
    cards: types.map((one) => cardOf(access, one, { models })),
    cardDesigns: types.filter(isNear).map((one) => cardDesign(definition, access, one)),
    rights: types.map((one) => [
      one,
      ...RECORD_ACTIONS.map((action) => permits(access.record(one, action)?.permits)),
      permits(access.reference(one)?.permits),
      permits(access.step(one)?.permits),
    ]),
    record: read && createProjector(access, read)(row, rowMarks(read, marks, row.id)),
    history: of.past(
      type,
      history.filter(({ path }) => read?.permits.some(({ visible }) => visible.has(path))),
    ),
    written: Object.entries(values).map(([field, value]) => {
      const target =
        access.record(type, 'update') && writeTarget(access, [type, 'update'], { marks, parties })
      return [
        checkCreate(access, type, { [field]: value }),
        target && checkUpdate(access, type, target, { [field]: value }),
      ]
    }),
  })
}

/**
 * The definition with every trace of the field taken out of the places a column may be written to (decision 0031 §7), and
 * without the lists that are empty then: whatever is left is what the change has no business with.
 */
export function withoutField(definition: JsonObject, field: string): unknown {
  const EMPTY = new Set(['{}', '[]'])
  const clean = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.filter((one) => one !== field).map(clean)
    if (typeof node !== 'object' || node === null) return node
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key]) => key !== field)
        .map(([key, value]) => [key, clean(value)] as const)
        .filter(([key, value]) => key !== 'archived_fields' || !EMPTY.has(JSON.stringify(value))),
    )
  }
  const LISTS = ['hidden_fields', 'readonly_fields', 'visible_fields']
  const { roles, views, ...rest } = clean(definition) as Record<string, Record<string, object>>
  const lean = (one: object, names: readonly string[]): object =>
    Object.fromEntries(
      Object.entries(one).flatMap(([name, value]: [string, unknown]) => {
        if (!names.includes(name)) return [[name, value]]
        const kept = Array.isArray(value)
          ? value
          : Object.fromEntries(
              Object.entries(value as object).filter(
                ([, list]) => name === 'visible_fields' || !EMPTY.has(JSON.stringify(list)),
              ),
            )
        return EMPTY.has(JSON.stringify(kept)) ? [] : [[name, kept]]
      }),
    )
  const each = (all: object = {}, names: readonly string[]): object =>
    Object.fromEntries(Object.entries(all).map(([id, one]) => [id, lean(one as object, names)]))
  return { ...rest, roles: each(roles, LISTS), views: each(views, ['filters']) }
}

export const expectOnlyTheField = (before: JsonObject, after: JsonObject, field = FIELD): void => {
  expect(withoutField(after, field)).toEqual(withoutField(before, field))
}
