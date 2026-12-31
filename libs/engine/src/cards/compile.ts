/**
 * What the cards of a definition are made of, read once per version with the rest of the access layer (decision 0032
 * §2). The order of the keys of an object is used nowhere: the database does not keep it. What has an order of its own
 * follows it (the sections of a `detail` view, the items of a list), the fields that of the first table of the type.
 */
import { GROUP_ITEM, placeNames } from '@qualitek/definition'
import type { AccessField, AccessModel, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, str, strings } from '@qualitek/definition/json'
import { defOf, labelOf, textOf } from '../access/column-names.ts'
import type { CompiledMenu } from '../access/menu-compile.ts'
import type { Needs } from '../access/readiness.ts'
import { columnOf, contextOf, innerColumn, tableOf } from '../access/view-compile.ts'
import type { CompiledTable, Context, TableColumn } from '../access/view-compile.ts'
import { groupColumns, groupFields, optionsOf } from '../access/view-columns.ts'
import { compileCondition } from '../records/model/condition.ts'
import type { Condition } from '../records/model/condition.ts'
import { pathTypes } from '../records/model/read-as.ts'
import type {
  ArrangedCard,
  CardCondition,
  CardEntry,
  CardPart,
  CardSection,
  CompiledCard,
  LinkedField,
} from './types.ts'

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
/** The history says them; the id is no field to read. */
const OF_EVERY_RECORD = ['id', 'created_at', 'created_by', 'updated_at', 'updated_by']

/** The first table of each type in the order of the menu, or the first by id of a type the menu has none of. */
function firstTables(
  ctx: Context,
  menu: CompiledMenu,
  tables: ReadonlyMap<string, CompiledTable>,
): readonly CompiledTable[] {
  const inMenu = menu.modules.flatMap(({ views }) =>
    views.flatMap(({ id }) => tables.get(id) ?? []),
  )
  const others = entries(get(ctx.definition, 'views'))
    .filter(([id, view]) => get(view, 'type') === 'grid' && !tables.has(id))
    .toSorted(([a], [b]) => byText(a, b))
    .flatMap(([id, view]) => tableOf(ctx, id, view)?.table ?? [])
  const all = [...inMenu, ...others]
  return all.filter(
    ({ recordType }, at) => all.findIndex((one) => one.recordType === recordType) === at,
  )
}

// ----------------------------------------------------------------------------- the fields of a type
interface TypeAt {
  readonly ctx: Context
  readonly type: string
  readonly def: JsonValue | undefined
  readonly table: CompiledTable | undefined
}

/** The names of the fields of the group in the order the table has them. */
function namesInTable({ table }: TypeAt, group: string): readonly string[] {
  const names = (table?.columns ?? []).flatMap(({ steps }) => {
    const [head, part] = steps.length === 1 ? (steps[0]?.path.split('.') ?? []) : []
    return head === group && part !== undefined ? [part] : []
  })
  return [...new Set(names)]
}

/** Before the others in the order the table has them, then by their number: any number of them may be columns of it. */
function placesInTable({ table, type }: TypeAt, places: readonly TableColumn[]): typeof places {
  const at = new Map<string, number>(
    (table?.columns ?? []).flatMap(({ steps: [step, ...rest] }, i) =>
      step?.type === type && step.index !== null && rest.length === 0
        ? [[`${step.path}[${String(step.index)}]`, i] as const]
        : [],
    ),
  )
  const placeOf = ({ path }: TableColumn): number =>
    at.get(path) ?? at.size + (table?.columns.length ?? 0)
  return places.toSorted((a, b) => placeOf(a) - placeOf(b))
}

function groupPart(at: TypeAt, field: AccessField, def: JsonValue | undefined): CardPart {
  const { ctx, type } = at
  const { path: name } = field
  const list = str(get(def, 'repeat_over'))
  const first = namesInTable(at, name)
  const cells = groupColumns(ctx.definition, type, name, null, first)
  const isAside = (part: string): boolean => {
    const own = get(get(def, 'fields'), part)
    return has(own, 'editable_by') && strings(get(own, 'editable_by')).length === 0
  }
  return {
    ...{ name, kind: 'group', label: labelOf(def), inner: [], list },
    columns: cells.flatMap((cell) => columnOf(ctx, type, cell, false) ?? []),
    items: optionsOf(ctx.definition, list),
    order: [...first, ...groupFields(get(def, 'fields')).filter((part) => !first.includes(part))],
    aside: new Set([...field.inner.keys()].filter(isAside)),
    ...{ isCustom: false, isParent: false },
  }
}

function fieldPart(at: TypeAt, field: AccessField): CardPart | null {
  const { ctx, type, def: typeDef } = at
  const { path: name } = field
  if (field.kind === 'group') return groupPart(at, field, get(get(typeDef, 'field_groups'), name))
  const def = defOf(ctx.definition, { type, path: name })
  const isLink = field.kind === 'link' && !field.engineWritten
  const kind = field.slots
    ? 'places'
    : field.kind === 'table'
      ? 'rows'
      : isLink && get(def, 'many') === true
        ? 'links'
        : 'fact'
  const own = columnOf(ctx, type, { path: name, summary: null }, false)
  if (own === null) return null
  const places = (field.slots ? placeNames(def ?? {}) : []).flatMap(
    (_, i) => columnOf(ctx, type, { path: `${name}[${String(i)}]`, summary: null }, false) ?? [],
  )
  return {
    ...{ name, kind, label: own.name, items: [], order: [], aside: new Set() },
    columns: kind === 'places' ? placesInTable(at, places) : [own],
    inner: [...field.inner.keys()]
      .toSorted(byText)
      .flatMap((part) => innerColumn(ctx, type, name, part) ?? []),
    list: str(get(get(def, 'rows'), 'over')),
    isCustom: get(def, 'custom') === true,
    isParent: (isLink && kind === 'fact') || name === str(get(typeDef, 'party_field')),
  }
}

const partsOf = (at: TypeAt): readonly CardPart[] =>
  [...(at.ctx.model.recordTypes.get(at.type)?.fields ?? [])]
    .filter(([name]) => !OF_EVERY_RECORD.includes(name))
    .toSorted(([a], [b]) => byText(a, b))
    .flatMap(([, field]) => fieldPart(at, field) ?? [])

// ----------------------------------------------------------------------------- the `detail` view
function linkedFields(ctx: Context, target: string): readonly LinkedField[] {
  return [...ctx.model.recordTypes].flatMap(([type, { fields, key }]) =>
    [...fields.values()]
      .filter((field) => field.kind === 'link' && !field.engineWritten && field.to === target)
      .map(({ path }) => ({
        ...{ type, field: path, isKeyPart: key.includes(path) },
        typeLabel: labelOf(get(get(ctx.definition, 'record_types'), type)),
        fieldLabel: ctx.nameOf({ type, path, item: null, index: null }).label,
      })),
  )
}

/** Null: it names nothing; the validator refuses that today. */
function entryOf(
  { ctx, type }: TypeAt,
  parts: readonly CardPart[],
  linkedBy: readonly LinkedField[],
  written: string,
): CardEntry | null {
  const part = (name: string, only: readonly string[] | null): CardEntry | null =>
    parts.some((one) => one.name === name) ? { is: 'part', name, only } : null
  if (written.startsWith('group:')) {
    const [, group = '', item] = written.split(':')
    const cells = parts.find(({ name }) => name === group)?.columns ?? []
    const own = cells.filter(({ steps: [step] }) => step?.item === item).map(({ path }) => path)
    return part(group, item === undefined ? null : own)
  }
  const [step, ...rest] = ctx.model.steps(type, written) ?? []
  if (step === undefined) {
    const linked = linkedBy.find((one) => `${one.type}.${one.field}` === written)
    return linked ? { is: 'linked', type: linked.type, field: linked.field } : null
  }
  if (rest.length === 0 && step.item === null) {
    const isPlace = step.index !== null
    return part(step.path, isPlace ? [`${step.path}[${String(step.index)}]`] : null)
  }
  const column = columnOf(ctx, type, { path: written, summary: null }, false)
  return column && { is: 'value', column }
}

type OfView = Pick<CompiledCard, 'sections' | 'header'>
type Written = Pick<CompiledCard, 'sections' | 'layout'>
const NOT_WRITTEN: OfView = { sections: null, header: null }

/** Of the first `detail` view of the type by id: nothing says which of two is meant. */
function writtenCard(
  at: TypeAt,
  parts: readonly CardPart[],
  linkedBy: readonly LinkedField[],
): OfView {
  const { ctx, type } = at
  const [view] = entries(get(ctx.definition, 'views'))
    .filter(([, one]) => get(one, 'type') === 'detail' && get(one, 'record_type') === type)
    .toSorted(([a], [b]) => byText(a, b))
    .map(([, one]) => one)
  if (view === undefined) return NOT_WRITTEN
  const section = (label: CardSection['label'], fields: JsonValue | undefined): CardSection => ({
    label,
    entries: strings(fields).flatMap((one) => entryOf(at, parts, linkedBy, one) ?? []),
  })
  const moduleName = (id: JsonValue | undefined): CardSection['label'] =>
    textOf(get(get(get(ctx.definition, 'modules'), str(id) ?? ''), 'label'))
  const header = strings(get(view, 'header')).flatMap(
    (path) => columnOf(ctx, type, { path, summary: null }, false) ?? [],
  )
  return {
    sections: [
      ...arr(get(view, 'sections')).map((one) =>
        section(textOf(get(one, 'label')), get(one, 'fields')),
      ),
      ...arr(get(view, 'extensions')).map((one) =>
        section(moduleName(get(one, 'module')), get(one, 'fields')),
      ),
    ],
    header: has(view, 'header') ? header : null,
  }
}

/** How the project has arranged the card. Null: it has not. */
function arrangedCard(
  at: TypeAt,
  parts: readonly CardPart[],
  linkedBy: readonly LinkedField[],
): ArrangedCard | null {
  const written = get(at.def, 'card_layout')
  if (written === undefined) return null
  const entriesOf = (names: JsonValue | undefined): readonly CardEntry[] =>
    strings(names).flatMap((one) => entryOf(at, parts, linkedBy, one) ?? [])
  return {
    tabs: arr(get(written, 'tabs')).map((tab) => ({
      id: str(get(tab, 'id')) ?? '',
      label: textOf(get(tab, 'label')),
      boxes: arr(get(tab, 'boxes')).map((box) => ({
        id: str(get(box, 'id')) ?? '',
        label: textOf(get(box, 'label')),
        isOff: get(box, 'off') === true,
        entries: entriesOf(get(box, 'fields')),
      })),
    })),
    hidden: entriesOf(get(written, 'hidden')),
  }
}

/** The values past a link, and of single cells, that a card names. */
export function valuesNamed({ sections, layout }: Written): readonly TableColumn[] {
  const named = [
    ...(sections ?? []).flatMap(({ entries: all }) => all),
    ...(layout?.tabs ?? []).flatMap(({ boxes }) => boxes.flatMap(({ entries: all }) => all)),
    ...(layout?.hidden ?? []),
  ]
  return named.flatMap((one) => (one.is === 'value' ? [one.column] : []))
}

// ----------------------------------------------------------------------------- when a field says something
/** The paths of this record, and of those linked to it, that a condition asks. */
export function pathsRead(when: Condition): readonly string[] {
  switch (when.op) {
    case 'unknown':
    case 'has_text':
      return []
    case 'not':
      return pathsRead(when.of)
    case 'all':
    case 'any':
      return when.of.flatMap(pathsRead)
    default:
      return [when.path, ...when.to.flatMap((to) => (to.is === 'field' ? [to.path] : []))]
  }
}

function conditionsOf(
  { ctx, type, def: typeDef }: TypeAt,
  parts: readonly CardPart[],
  settings: JsonObject,
): readonly CardCondition[] {
  const asOf = pathTypes(ctx.definition, ctx.model)
  const read = (
    { path, steps: [step] }: TableColumn,
    def: JsonValue | undefined,
    group: string | null,
  ): CardCondition[] => {
    const written = get(def, 'visible_when')
    if (written === undefined || step === undefined) return []
    const inGroup = group === null ? undefined : get(get(typeDef, 'field_groups'), group)
    const siblings = new Set(entries(get(inGroup, 'fields')).map(([name]) => name))
    const when = compileCondition(written, { settings, siblings, asOf: asOf(type, group) })
    const needs = pathsRead(when).map((asked): [string, Needs] => {
      const at = asked.replace(GROUP_ITEM, step.item ?? '')
      return [asked, columnOf(ctx, type, { path: at, summary: null }, false)?.needs ?? null]
    })
    return [{ path, steps: [step], item: step.item, when, needs: new Map(needs) }]
  }
  return parts.flatMap(({ name, kind, columns, inner }) => {
    if (kind === 'group') {
      const defs = get(get(get(typeDef, 'field_groups'), name), 'fields')
      return columns.flatMap((cell) =>
        read(cell, get(defs, cell.steps[0]?.path.split('.')[1] ?? ''), name),
      )
    }
    const def = defOf(ctx.definition, { type, path: name })
    const whole = columnOf(ctx, type, { path: name, summary: null }, false)
    const defs = get(def, kind === 'rows' ? 'columns' : 'through')
    return [
      ...(whole === null ? [] : read(whole, def, null)),
      ...inner.flatMap((one) => read(one, get(defs, one.path.split('.')[1] ?? ''), null)),
    ]
  })
}

/** By id of the record type. */
export function compileCards(
  definition: JsonObject,
  model: AccessModel,
  {
    menu,
    tables,
  }: { readonly menu: CompiledMenu; readonly tables: ReadonlyMap<string, CompiledTable> },
): ReadonlyMap<string, CompiledCard> {
  const ctx = contextOf(definition, model)
  const first = firstTables(ctx, menu, tables)
  const place = (type: string): number => {
    const found = first.findIndex(({ recordType }) => recordType === type)
    return found === -1 ? first.length : found
  }
  const settings = Object.fromEntries(entries(get(get(definition, 'project'), 'settings')))
  return new Map(
    [...model.recordTypes.keys()].map((type) => {
      const def = get(get(definition, 'record_types'), type)
      const table = first.find(({ recordType }) => recordType === type)
      const at: TypeAt = { ctx, type, def, table }
      const parts = partsOf(at)
      const linkedBy = linkedFields(ctx, type).toSorted(
        (a, b) =>
          place(a.type) - place(b.type) || byText(a.type, b.type) || byText(a.field, b.field),
      )
      const { sections, header } = writtenCard(at, parts, linkedBy)
      const ofParts = parts.flatMap(({ columns, inner }) => [...columns, ...inner])
      const inTable = table?.columns ?? parts.flatMap(({ columns }) => columns)
      const layout = arrangedCard(at, parts, linkedBy)
      const values = valuesNamed({ sections, layout })
      const lists = new Set([
        ...[...ofParts, ...inTable, ...values, ...(header ?? [])].flatMap(({ list }) => list ?? []),
        ...parts.flatMap(({ kind, list }) => (kind === 'rows' && list !== undefined ? [list] : [])),
      ])
      const card: CompiledCard = {
        ...{ parts, sections, layout, header, table: inTable, linkedBy },
        conditions: conditionsOf(at, parts, settings),
        lists: new Map([...lists].map((list) => [list, optionsOf(definition, list)])),
      }
      return [type, card]
    }),
  )
}
