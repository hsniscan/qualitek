/**
 * What it does that a column is taken away or comes back, for the page that is read before (decision 0031, "6b-2'nin
 * tarifi", Adım 5): the part that follows from the definition. In how many records it has a value the database counts.
 */
import type { JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { ColumnList } from './column-lists.ts'
import { readersOf } from './effect.ts'
import type { NamedRole } from './effect.ts'
import type { FieldOf } from './names.ts'

export interface StandingEffect {
  readonly kind: 'archive' | 'restore'
  readonly label: Label
  /** Every table it goes from, or comes back to. */
  readonly tables: readonly Label[]
  readonly places: readonly ('filter' | 'form' | 'queue')[]
  /** Of the roles that read the records, while it is there: before it goes, after it is back. */
  readonly sees: readonly NamedRole[]
  readonly hidden: readonly NamedRole[]
  /** The places it stood in that are not there any more. */
  readonly skipped: number
}

const USES = ['filter', 'form', 'queue'] as const

export function standingEffect(
  /** In which the column is. */
  definition: JsonObject,
  compiled: CompiledAccess,
  {
    kind,
    at,
    lists,
    skipped = 0,
  }: {
    readonly kind: StandingEffect['kind']
    readonly at: FieldOf
    /** Those it is in. */
    readonly lists: readonly ColumnList[]
    readonly skipped?: number
  },
): StandingEffect {
  const def = get(get(get(get(definition, 'record_types'), at.type), 'fields'), at.field)
  const views = lists.flatMap(({ use, place }) => (use === 'column' ? [place[1]] : []))
  const readers = readersOf(definition, compiled, at)
  return {
    kind,
    label: labelOf(def),
    tables: [...compiled.tables.values()]
      .filter(({ id }) => views.includes(id))
      .map(({ label }) => label),
    places: USES.filter((one) => lists.some(({ use }) => use === one)),
    sees: readers.filter(({ sees }) => sees).map(({ role }) => role),
    hidden: readers.filter(({ sees }) => !sees).map(({ role }) => role),
    skipped,
  }
}
