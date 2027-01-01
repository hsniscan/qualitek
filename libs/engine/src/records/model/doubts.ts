/**
 * Values that may stand and may still be wrong (decision 0034 §4c): a day of something done that is still to come, and
 * what a `check` rule with `else: warn` says of the fields of one record. Nothing here keeps anybody from writing, and
 * nothing is stored: it is worked out whenever a record is read. read/doubts.ts asks the same of the database.
 */
import type { AccessModel, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, isObject } from '@qualitek/definition/json'
import type { Clock } from './clock.ts'
import { pathsRead } from './condition.ts'
import type { Condition, Operand } from './condition.ts'
import { evaluate } from './evaluate.ts'
import { fits } from './filter.ts'
import { frozenMap } from './frozen.ts'
import { ownField } from './paths.ts'
import { readField } from './place-field.ts'
import { conditionReader } from './read-as.ts'
import { storedValue } from './stored.ts'
import type { Doubt, DoubtAsked, PartField, ReadAs, RecordModel } from './types.ts'

/** The rule of a day that is still to come. No id of a definition begins with `$`. */
export const AHEAD = '$ahead'

/** The value at `path` is doubtful, as the rule says. */
export interface Doubted {
  readonly path: string
  readonly rule: string
}

const ASKED: readonly PartField['type'][] = [
  ...(['text', 'long_text', 'number', 'boolean', 'date', 'datetime', 'choice'] as const),
]
const TIMES: readonly ReadAs[] = ['date', 'datetime']

const isAsked = ({ plain }: RecordModel, path: string): boolean =>
  ASKED.includes(plain.get(path)?.type ?? 'closed')

/** Whether one record alone tells it, here and in the database alike: its ordinary fields beside each other and constants. */
function isTold(model: RecordModel, c: Condition): boolean {
  switch (c.op) {
    case 'unknown':
    case 'has_text':
    case 'has_doubt':
      return false
    case 'not':
      return isTold(model, c.of)
    case 'all':
    case 'any':
      return c.of.every((one) => isTold(model, one))
    default: {
      const { op, as } = c
      const isKnown = (to: Operand): boolean => {
        if (to.is !== 'field') return to.is !== 'unknown'
        const isAlike = to.as === as || (TIMES.includes(to.as) && TIMES.includes(as))
        return isAsked(model, to.path) && isAlike && op !== 'contains'
      }
      return isAsked(model, c.path) && fits(op, as) && c.to.every(isKnown)
    }
  }
}

/** The fields whose values are asked, without those they are compared with: there the mark stands. */
function marked(c: Condition): readonly string[] {
  if (c.op === 'not') return marked(c.of)
  if (c.op === 'all' || c.op === 'any') return c.of.flatMap(marked)
  return 'path' in c ? [c.path] : []
}

function askedAt(model: RecordModel, path: string): readonly DoubtAsked[] {
  const found = ownField(model, path)
  if (found === null) return []
  const { field, item } = found
  const isPart = field.type !== 'link' && field.type !== 'table' && field.type !== 'group'
  return isPart ? [{ path, field, item }] : []
}

const doubtOf = (
  model: RecordModel,
  { rule, message = {} }: Pick<Doubt, 'rule'> & Partial<Pick<Doubt, 'message'>>,
  paths: readonly string[],
  when: Condition,
): Doubt => ({
  ...{ rule, message, when, paths: [...new Set(paths)] },
  asks: [...new Set(pathsRead(when))].flatMap((path) => askedAt(model, path)),
})

const WRITES: readonly (JsonValue | undefined)[] = ['create', 'update']

function ruleDoubt(
  model: RecordModel,
  rule: JsonValue,
  conditionOf: (type: string, where: JsonValue) => Condition,
): readonly Doubt[] {
  const [id, check] = [get(rule, 'id'), get(rule, 'check')]
  const on = arr(get(rule, 'on'))
  const isOfWrites = on.length > 0 && on.every((one) => WRITES.includes(one))
  if (typeof id !== 'string' || check === undefined || has(rule, 'lookup')) return []
  if (get(rule, 'else') !== 'warn' || !isOfWrites) return []
  const held = conditionOf(model.id, check)
  const when = get(rule, 'when')
  const doubtful: Condition = {
    op: 'all',
    of: [...(when === undefined ? [] : [conditionOf(model.id, when)]), { op: 'not', of: held }],
  }
  const said = get(rule, 'message') ?? get(rule, 'label')
  const message = Object.fromEntries(
    entries(said).filter((one): one is [string, string] => typeof one[1] === 'string'),
  )
  return isTold(model, doubtful)
    ? [doubtOf(model, { rule: id, message }, marked(held), doubtful)]
    : []
}

function aheadOf(model: RecordModel, field: PartField, path: string): readonly Doubt[] {
  const isDone = (field.type === 'date' || field.type === 'datetime') && field.happened === true
  if (!isDone) return []
  const when: Condition = { op: 'gt', path, as: field.type, to: [{ is: 'today' }] }
  return [doubtOf(model, { rule: AHEAD }, [path], when)]
}

/** Fields of the record itself and of its groups; what stands beside a link or in a table is not asked yet. */
const daysAhead = (model: RecordModel): readonly Doubt[] =>
  [...model.fields].flatMap(([name, field]) => {
    if (field.type === 'link' || field.type === 'table') return []
    if (field.type !== 'group') return aheadOf(model, readField(field), name)
    return [...field.items].flatMap(([item, { fields }]) =>
      [...fields].flatMap(([part, one]) => aheadOf(model, readField(one), `${item}.${part}`)),
    )
  })

/** By record type; only of types that have one. */
export function compileDoubts(
  definition: JsonObject,
  access: AccessModel,
  models: ReadonlyMap<string, RecordModel>,
): ReadonlyMap<string, readonly Doubt[]> {
  const conditionOf = conditionReader(definition, access)
  const rules = arr(get(definition, 'rules'))
  return frozenMap(
    [...models].flatMap(([id, model]): (readonly [string, readonly Doubt[]])[] => {
      const own = rules.filter((rule) => get(rule, 'record_type') === id)
      const doubts = [
        ...own.flatMap((rule) => ruleDoubt(model, rule, conditionOf)),
        ...daysAhead(model),
      ]
      return doubts.length === 0 ? [] : [[id, doubts]]
    }),
  )
}

function valueIn(data: JsonObject, { field, item }: DoubtAsked): JsonValue | null {
  const [head = '', part = ''] = field.path.split('.')
  if (item === null) return storedValue(field, data[head])
  const items = data[head]
  return storedValue(field, isObject(items) ? get(items[item], part) : undefined)
}

export interface DoubtfulRecord {
  /** As it is stored. */
  readonly data: JsonObject
  /** Whether the person sees a field on this record, by its path in a role's field list. */
  readonly shows: (path: string) => boolean
  readonly clock: Clock
}

/** What is doubtful of a record. Whoever does not see every field a rule asks is told nothing of it. */
export function doubtsOf(
  doubts: readonly Doubt[],
  { data, shows, clock }: DoubtfulRecord,
): readonly Doubted[] {
  return doubts.flatMap(({ rule, paths, asks, when }) => {
    if (!asks.every(({ field }) => shows(field.path))) return []
    const values = new Map(asks.map((one) => [one.path, valueIn(data, one)]))
    const isDoubtful = evaluate(when, { read: (path) => values.get(path), clock }) === true
    return isDoubtful ? paths.map((path) => ({ path, rule })) : []
  })
}
