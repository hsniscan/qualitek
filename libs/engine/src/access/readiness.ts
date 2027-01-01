/**
 * What of a definition does not work yet (decision 0021 §4). The definition itself tells which part a field, a list or
 * a table leans on; RUNS tells which parts there are. A part that comes turns its line on, and what said "not yet"
 * about it is gone from every project: a mark in the definition would stay in those that are installed.
 */
import type { AccessField, AccessModel, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'

export interface Runs {
  /** Values worked out from the record itself or gathered from others. */
  readonly computed: boolean
  /** The steps and states of the workflows, and who did them when. */
  readonly steps: boolean
  /** What fills fields in, opens records and checks them; also in the records that stood before a rule came. */
  readonly rules: boolean
  /** Only the rules that write what they look up into a record that is written (decision 0030 §1, §7). */
  readonly fills: boolean
}

export const RUNS: Runs = { computed: false, steps: false, rules: false, fills: true }

/**
 * The part a value comes from. `uploads`: gathered from others, and until that runs only a file fills it in (`importable`,
 * decision 0034 §5): it has values already. null: from a person, or from what the engine does already.
 */
export type Needs = 'computed' | 'steps' | 'uploads' | null

const WORKED_OUT: readonly unknown[] = ['computed', 'rollup']

/** `def`: the field as the definition writes it; undefined when the engine adds it. */
export function fieldNeeds(field: AccessField, def: JsonValue | undefined): Needs {
  if (field.loaded !== undefined) return 'uploads'
  if (WORKED_OUT.includes(get(def, 'type'))) return 'computed'
  return field.type === '_state' || field.stateField !== undefined ? 'steps' : null
}

/** The first part of `needs` that is not there; null: everything is. */
export function firstMissing(needs: readonly Needs[], runs: Runs): 'computed' | 'steps' | null {
  return (
    (needs.find((need) => need !== null && need !== 'uploads' && !runs[need]) as
      'computed' | 'steps' | undefined) ?? null
  )
}

/** Record type -> those a rule fills in from its records: whoever keeps such a table keeps the rules. */
export function ruleTables(
  definition: JsonValue,
  { recordTypes }: AccessModel,
): ReadonlyMap<string, readonly string[]> {
  const rules = get(definition, 'rules')
  const found = (Array.isArray(rules) ? (rules as readonly JsonValue[]) : []).flatMap((rule) => {
    const [table, type] = [get(get(rule, 'lookup'), 'table'), get(rule, 'record_type')]
    const known = typeof table === 'string' && typeof type === 'string' && recordTypes.has(type)
    return known ? [{ table, type }] : []
  })
  const byTable = Map.groupBy(found, ({ table }) => table)
  return new Map([...byTable].map(([t, all]) => [t, [...new Set(all.map(({ type }) => type))]]))
}
