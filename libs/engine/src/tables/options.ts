/**
 * The options of a list, changed from the page of a column that shows them (decision 0031 §9, "6b-4'ün tarifi"): given
 * another name, added at the end, closed and opened again. None is taken away, and an id never becomes another one, so
 * nothing is written into any record. The list is that of every table that uses it. Pure, like planAddColumn.
 */
import { optionUses, setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue, OptionUse } from '@qualitek/definition'
import { arr, entries, get, isObject, isString, str } from '@qualitek/definition/json'
import { labelOf, textOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import { compileAccess } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { TableColumn } from '../access/view-compile.ts'
import { optionsOf } from '../access/view-columns.ts'
import { optionNameParts } from '../records/model/option-name.ts'
import { labelProblem } from './column.ts'
import { finish } from './finish.ts'
import type { TablePatch } from './finish.ts'
import { looks, namesIn } from './names.ts'
import { lookedUpFields } from './option-fields.ts'
import { ownColumn } from './own-columns.ts'
import type { OwnColumn } from './own-columns.ts'
import { invalid, refused } from './refusal.ts'
import type { NotClosable, Refused, RemovalPlace } from './refusal.ts'
import { placeOfProblem } from './removal.ts'

/** Of one list, open and closed together. A list written for a new column begins with fewer (MAX_OPTIONS). */
export const MAX_LISTED = 200

export interface EditOptions extends OwnColumn {
  readonly names: readonly { readonly option: string; readonly label: string }[]
  /** The names of the new ones, in their order. */
  readonly added: readonly string[]
  readonly closed: readonly string[]
  readonly opened: readonly string[]
}

/** A table whose rows rules look records up by, with an option of the list. */
export interface RuleTable {
  readonly type: string
  readonly label: Label
  readonly appliesTo: readonly Label[]
}

/** What the list is in the project, whatever is asked of it. */
interface ListUse {
  /** A group or a table has a part for each option: there are no more and no fewer of them, only their names change. */
  readonly onlyNames: boolean
  /** Every table that shows an option of it, or has a column or a row for each. */
  readonly tables: readonly Label[]
  readonly ruleTables: readonly RuleTable[]
}

export interface OptionFact {
  readonly id: string
  readonly label: Label
  readonly isOpen: boolean
  /** Where the project names it: that keeps it from being closed, and is told when it gets another name. */
  readonly places: readonly RemovalPlace[]
}

export interface OptionFacts extends ListUse {
  readonly ok: true
  readonly recordType: string
  /** For the questions about the records. It is told to nobody: that of an added column has its first name in it. */
  readonly list: string
  readonly limit: number
  /** In the order they are offered in. */
  readonly items: readonly OptionFact[]
}

export interface OptionsEffect extends ListUse {
  readonly kind: 'options'
  readonly renamed: readonly {
    readonly option: string
    readonly was: Label
    readonly label: Label
    readonly usedIn: readonly RemovalPlace[]
    /** Its short name goes: a form would go on saying the old one. */
    readonly losesShort?: Label
  }[]
  readonly added: readonly Label[]
  readonly closed: readonly { readonly option: string; readonly label: Label }[]
  readonly opened: readonly { readonly option: string; readonly label: Label }[]
}

export interface OptionsPlan extends TablePatch {
  readonly recordType: string
  /** As of OptionFacts. */
  readonly list: string
  readonly effect: OptionsEffect
}

interface Found {
  readonly ok: true
  readonly recordType: string
  readonly list: string
}
function listOfColumn(
  definition: JsonObject,
  asked: OwnColumn,
  compiled: CompiledAccess,
): Found | Refused {
  const found = ownColumn(definition, asked, compiled)
  if (!found.ok) return found
  const list = get(found.def, 'options')
  if (get(found.def, 'type') !== 'choice' || !isString(list)) return invalid('field', 'enum')
  return { ok: true, recordType: found.at.type, list }
}

const groupsOf = (definition: JsonObject, type: string): JsonValue | undefined =>
  get(get(get(definition, 'record_types'), type), 'field_groups')
const hasRowsOf = (field: JsonValue | undefined, list: string): boolean =>
  get(get(field, 'rows'), 'over') === list

/** Whether a group or a table of some records is built on the list. */
const isBuiltOn = (definition: JsonObject, list: string): boolean =>
  entries(get(definition, 'record_types')).some(
    ([type, def]) =>
      entries(groupsOf(definition, type)).some(([, one]) => get(one, 'repeat_over') === list) ||
      entries(get(def, 'fields')).some(([, field]) => hasRowsOf(field, list)),
  )

/** The option stands in its cells, over it, or in the table it opens. */
function shows(definition: JsonObject, column: TableColumn, list: string): boolean {
  if (column.list === list) return true
  return column.steps.some(({ type, path, item }) => {
    const [head = ''] = path.split('.')
    if (item !== null) return get(get(groupsOf(definition, type), head), 'repeat_over') === list
    return hasRowsOf(get(get(get(get(definition, 'record_types'), type), 'fields'), head), list)
  })
}

function useOf(definition: JsonObject, list: string, compiled: CompiledAccess): ListUse {
  const tables = [...compiled.tables.values()]
  const types = new Set(lookedUpFields(definition, list).map(({ type }) => type))
  return {
    onlyNames: isBuiltOn(definition, list),
    tables: tables
      .filter(({ columns }) => columns.some((column) => shows(definition, column, list)))
      .map(({ label }) => label),
    ruleTables: [...types].map((type) => {
      const table = tables.find(({ recordType }) => recordType === type)
      return {
        type,
        label: table?.label ?? labelOf(get(get(definition, 'record_types'), type)),
        appliesTo: (table?.appliesTo ?? []).map(({ label }) => label),
      }
    }),
  }
}

/** Each place once, however often the option is in it. */
function placesOf(
  definition: JsonObject,
  uses: readonly OptionUse[],
  list: string,
  option: string,
): readonly RemovalPlace[] {
  const mine = uses.filter((one) => one.list === list && one.option === option)
  return [...new Set(mine.map(({ where }) => where))].map((where) =>
    placeOfProblem(definition, where),
  )
}

/**
 * Refused as planEditOptions refuses a column it does not know. `uses`: optionUses(definition), which is worked out once
 * for all lists and takes as long as to validate the definition; for a caller that keeps it.
 */
export function optionFacts(
  definition: JsonObject,
  asked: OwnColumn,
  compiled: CompiledAccess = compileAccess(definition),
  uses: readonly OptionUse[] = optionUses(definition),
): OptionFacts | Refused {
  const found = listOfColumn(definition, asked, compiled)
  if (!found.ok) return found
  const { recordType, list } = found
  return {
    ...{ ok: true, recordType, list, limit: MAX_LISTED },
    ...useOf(definition, list, compiled),
    items: optionsOf(definition, list).map(({ id, label, active }) => ({
      ...{ id, label, isOpen: active },
      places: placesOf(definition, uses, list, id),
    })),
  }
}

/** An option as it is before and after. */
interface Item {
  readonly id: string
  readonly node: JsonObject
  readonly was: JsonObject | null
  /** The name it is given now, and which of the names that were sent that is. */
  readonly given: { readonly at: string; readonly name: string } | null
}
const isOpen = (node: JsonObject): boolean => get(node, 'active') !== false
const idOf = (node: JsonValue): string => str(get(node, 'id')) ?? ''

/** What people write for an option of this name. */
const namesOf = (name: string): readonly string[] => [name, ...optionNameParts(name)].map(looks)
const shortsOf = (node: JsonObject): readonly string[] =>
  Object.values(textOf(get(node, 'short')) ?? {}).map(looks)
const allNames = (node: JsonObject): readonly string[] => [
  ...Object.values(labelOf(node)).flatMap(namesOf),
  ...shortsOf(node),
]

/**
 * Whether a text that means one of the two could come to mean the other: a cell finds an option by its whole name first,
 * then by a part of it, then by its id. Two that share only a part are told apart by the person.
 */
function isTakenBy(name: string, { id, node, was, given }: Item, isAdded: boolean): boolean {
  if (allNames(node).includes(looks(name))) return true
  const said = namesOf(name)
  if (shortsOf(node).some((short) => said.includes(short))) return true
  const own = looks(id)
  if (!said.includes(own)) return false
  // the other one gives the name away: two names may change places
  const isGivenAway = given !== null && was !== null && allNames(was).includes(own)
  return isAdded || !isGivenAway
}

function nameTaken(items: readonly Item[]): Refused | null {
  for (const one of items) {
    if (one.given === null) continue
    const { at, name } = one.given
    const other = items.find((o) => o !== one && isTakenBy(name, o, one.was === null))
    if (other !== undefined) {
      const { node } = other
      return refused({
        ...{ code: 'option_name_taken', at },
        ...{ isOpen: isOpen(node), like: labelOf(node) },
      })
    }
  }
  return null
}

/** What is wrong with the request itself, whatever the names are. */
function wrongWith(
  standing: ReadonlyMap<string, JsonObject>,
  { names, added, closed, opened }: EditOptions,
): Refused | null {
  const unknown = (list: string, options: readonly string[]): { at: string; rule: string }[] =>
    options.flatMap((id, i) =>
      standing.has(id) ? [] : [{ at: `${list}.${String(i)}`, rule: 'enum' }],
    )
  const named = names.map(({ option }) => option)
  const missing = [
    ...unknown('names', named),
    ...unknown('closed', closed),
    ...unknown('opened', opened),
  ]
  if (missing.length > 0) return refused({ code: 'validation_failed', problems: missing })
  const isTwice = (all: readonly string[]): boolean => new Set(all).size < all.length
  if (isTwice([...closed, ...named]) || isTwice([...closed, ...opened]))
    return invalid('options', 'twice')
  const isKept = (id: string): boolean =>
    standing.get(id)?.['active'] === false && !opened.includes(id)
  const problems = [
    ...names.map(({ option, label }, i) => ({
      at: `names.${String(i)}`,
      // an option nobody can choose is called as it was when it was chosen
      rule: labelProblem(label.trim()) ?? (isKept(option) ? 'closed' : null),
    })),
    ...added.map((label, i) => ({
      ...{ at: `added.${String(i)}`, rule: labelProblem(label.trim()) },
    })),
  ].flatMap(({ at, rule }) => (rule === null ? [] : [{ at, rule }]))
  return problems.length > 0 ? refused({ code: 'validation_failed', problems }) : null
}

const without = (node: JsonObject, key: string): JsonObject =>
  Object.fromEntries(entries(node).filter(([name]) => name !== key))

/** One that stands, as it is afterwards; the same node when nothing is asked of it. */
function edited(definition: JsonObject, node: JsonObject, asked: EditOptions): Item {
  const id = idOf(node)
  const at = asked.names.findIndex(({ option }) => option === id)
  const name = asked.names[at]?.label.trim()
  const label = name === undefined ? null : namesIn(definition, name)
  const isRenamed =
    label !== null && Object.entries(label).some(([lang, text]) => labelOf(node)[lang] !== text)
  const called: JsonObject = isRenamed ? { ...without(node, 'short'), label } : node
  const isClosing = asked.closed.includes(id) && isOpen(node)
  const isOpening = asked.opened.includes(id) && !isOpen(node)
  const given = isRenamed ? { at: `names.${String(at)}`, name: name ?? '' } : null
  const next = isClosing
    ? { ...called, active: false }
    : isOpening
      ? without(called, 'active')
      : called
  return { id, node: next, was: node, given }
}

/** At the end of the list: where others have a place in it, after the last of them. */
function newItems(
  definition: JsonObject,
  standing: readonly JsonObject[],
  added: readonly string[],
  ids: readonly string[],
): readonly Item[] {
  const orders = standing.map((node) => get(node, 'order')).filter((one) => typeof one === 'number')
  const last = orders.length === 0 ? null : Math.max(...orders)
  return added.map((text, i) => {
    const [id, name] = [ids[i], text.trim()]
    if (id === undefined) throw new Error('an id is needed for every option that is added')
    const order = last === null ? {} : { order: last + 1 + i }
    const node = { id, label: namesIn(definition, name), ...order }
    return { id, node, was: null, given: { at: `added.${String(i)}`, name } }
  })
}

const effectOf = (
  items: readonly Item[],
  use: ListUse,
  usedIn: (option: string) => readonly RemovalPlace[],
): OptionsEffect => {
  const turned = (to: boolean): OptionsEffect['closed'] =>
    items.flatMap(({ id, node, was }) =>
      was !== null && isOpen(node) === to && isOpen(was) !== to
        ? [{ option: id, label: labelOf(node) }]
        : [],
    )
  return {
    kind: 'options',
    renamed: items.flatMap(({ id, node, was, given }) => {
      if (was === null || given === null) return []
      const short = textOf(get(was, 'short'))
      const names = { was: labelOf(was), label: labelOf(node), usedIn: usedIn(id) }
      return [{ option: id, ...names, ...(short === null ? {} : { losesShort: short }) }]
    }),
    added: items.flatMap(({ node, was }) => (was === null ? [labelOf(node)] : [])),
    closed: turned(false),
    opened: turned(true),
    ...use,
  }
}

/**
 * `ids`: one for each option that is added, made by the caller; they are not told before it is saved. Whether a closed
 * one stands in a row of a rule table (lookedUpFields) only the database knows: the caller asks. The last two as of
 * optionFacts.
 */
export function planEditOptions(
  definition: JsonObject,
  asked: EditOptions,
  ids: readonly string[],
  compiled: CompiledAccess = compileAccess(definition),
  uses: readonly OptionUse[] = optionUses(definition),
): OptionsPlan | Refused | NotClosable {
  const found = listOfColumn(definition, asked, compiled)
  if (!found.ok) return found
  const { recordType, list } = found
  const at = ['option_lists', list, 'items']
  const standing = arr(get(get(get(definition, 'option_lists'), list), 'items')).filter(isObject)
  const use = useOf(definition, list, compiled)
  if (use.onlyNames && [asked.added, asked.closed, asked.opened].some((all) => all.length > 0))
    return invalid('options', 'only_names')
  const wrong = wrongWith(new Map(standing.map((node) => [idOf(node), node])), asked)
  if (wrong !== null) return wrong
  const items = [
    ...standing.map((node) => edited(definition, node, asked)),
    ...newItems(definition, standing, asked.added, ids),
  ]
  if (items.every(({ node, was }) => node === was)) return invalid('options', 'same')
  if (!items.some(({ node }) => isOpen(node))) return invalid('closed', 'last')
  if (asked.added.length > 0 && items.length > MAX_LISTED)
    return refused({ code: 'options_full', limit: MAX_LISTED })
  const taken = nameTaken(items)
  if (taken !== null) return taken
  const usedIn = (option: string): readonly RemovalPlace[] =>
    placesOf(definition, uses, list, option)
  const effect = effectOf(items, use, usedIn)
  const options = effect.closed
    .map(({ option }) => ({ option, places: usedIn(option) }))
    .filter(({ places }) => places.length > 0)
  if (options.length > 0) return { ok: false, code: 'option_not_closable', options }
  const nodes = items.map(({ node }) => node)
  const done = finish(definition, setIn(definition, at, nodes))
  return done.ok ? { ...done, recordType, list, effect } : done
}
