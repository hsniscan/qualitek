/**
 * The options of a column that is added (decision 0031, "6b-3'ün tarifi"): the lists of the project it may be given, and
 * a list that is written for it alone.
 */
import { moduleMayName } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { entries, get, str } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import { compileAccess } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable } from '../access/view-compile.ts'
import { optionsOf } from '../access/view-columns.ts'
import { namesIn } from './names.ts'
import { inlineTable } from './places.ts'

export interface ChoiceList {
  /** What a request names it by. */
  readonly id: string
  readonly label: Label
  /** The names of the open ones, in the order they are offered in a cell. */
  readonly options: readonly Label[]
}

const moduleOf = (definition: JsonObject, { recordType }: CompiledTable): string =>
  str(get(get(get(definition, 'record_types'), recordType), 'module')) ?? ''

/**
 * Without those the validator would refuse here (a module names its own lists and those of the modules it requires), those
 * nothing can be chosen from, and those that were written for another column.
 */
export function listsFor(definition: JsonObject, table: CompiledTable): readonly ChoiceList[] {
  const from = moduleOf(definition, table)
  return entries(get(definition, 'option_lists')).flatMap(([id, list]) => {
    const isOffered =
      get(list, 'custom') !== true && moduleMayName(definition, from, get(list, 'module'))
    const options = isOffered ? optionsOf(definition, id).filter(({ active }) => active) : []
    if (options.length === 0) return []
    return [{ id, label: labelOf(list), options: options.map(({ label }) => label) }]
  })
}

/** In no order: a stored definition keeps none. Null: as `not_found` of planAddColumn. */
export function choiceLists(
  definition: JsonObject,
  view: string,
  compiled: CompiledAccess = compileAccess(definition),
): readonly ChoiceList[] | null {
  const table = inlineTable(compiled, view)
  return table === null ? null : listsFor(definition, table)
}

/**
 * The list of one column. It is called as the column was when it was added and is never told of: the column may be given
 * another name, and the old one is nobody's business then.
 */
export const ownList = (
  definition: JsonObject,
  table: CompiledTable,
  { label, options }: { readonly label: string; readonly options: readonly string[] },
): JsonObject => ({
  label: namesIn(definition, label),
  module: moduleOf(definition, table),
  custom: true,
  items: options.map((name, i) => ({
    id: `option_${String(i + 1)}`,
    label: namesIn(definition, name),
  })),
})
