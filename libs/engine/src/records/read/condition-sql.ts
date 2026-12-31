/**
 * The filter of a person as SQL (decision 0019 §1, §2 "Koşul"): the twin of evaluate (model/evaluate.ts), whose answers
 * it gives for every record. Each question is answered with true or false and never with null, so that "not" turns it.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import type { JsonValue } from '@qualitek/definition'
import type { ValueQuery } from '../../access/linked-values.ts'
import { ALWAYS, both, either, NEVER } from '../../access/sql-parts.ts'
import type { Condition as SqlCondition, Fragment } from '../../access/sql-parts.ts'
import type { Condition, FieldOp, Operand } from '../model/condition.ts'
import { FROM, foldKey, TO } from '../model/fold.ts'
import { rowId } from '../model/ids.ts'
import { JOINERS, withoutJoiners } from '../model/text.ts'
import { checkMoment } from '../model/times.ts'
import type { ReadAs } from '../model/types.ts'

type Value = RawBuilder<unknown>
type Asked = Extract<Condition, { path: string }>
/** What is asked of a value: a constant, or a day that a moment falls on. */
type Known = Extract<Operand, { is: 'fixed' | 'day' }>
/** Another field of the same record; only a rule asks that (model/doubts.ts). */
type Beside = Extract<Operand, { is: 'field' }>

export interface ConditionFields {
  /** The values of the field a path names; null: no record has any that is shown. */
  readonly valuesOf: (path: string) => ValueQuery<unknown> | null
  /** The texts that do not fit their fields, of a row; asked for before anything is written of the statement. */
  readonly texts: () => (row: string) => Fragment
  /** Whether something in one of the fields is doubtful; null: in any. Asked for before, as the texts are. */
  readonly doubts: (paths: readonly string[] | null) => (row: string) => SqlCondition
  /** That of the project: a day is one there. */
  readonly timeZone: string
}

/** The type a value of the field has in the database, by what it is compared as. */
const TYPES: Readonly<Partial<Record<Exclude<ReadAs, null>, string>>> = {
  boolean: 'boolean',
  datetime: 'timestamptz',
  link: 'uuid',
  number: 'numeric',
}

/** A person writes constants. `today` of a view has its day by now (onDay), and a view whose filter asks for more than
 * constants is offered to nobody (isListable). */
function knownOnly(to: readonly Operand[]): readonly Known[] {
  return to.map((operand) => {
    if (operand.is === 'fixed' || operand.is === 'day') return operand
    throw new Error(`condition: '${operand.is}' is no constant`)
  })
}

/**
 * Whether a value of the field can be this one. A person's filter has been asked already; what a definition writes may
 * be of another type (a number beside a moment), which is equal to nothing, as in evaluate, and no error of the database.
 */
function isOf(as: ReadAs, value: JsonValue): boolean {
  switch (as) {
    case null:
      return false
    case 'any':
      return value !== null && typeof value !== 'object'
    case 'number':
    case 'boolean':
      return typeof value === as
    case 'datetime':
      return typeof value === 'string' && checkMoment(value) === value
    case 'link':
      return value !== null && rowId(value) === value
    default:
      return typeof value === 'string'
  }
}

const parameter = (value: JsonValue): string =>
  typeof value === 'string' ? value : JSON.stringify(value)
const listed = (values: readonly Known[], type: string): Fragment =>
  sql`${values.map(({ value }) => parameter(value))}::text[]::${sql.raw(type)}[]`

/** `test` is asked of the value and one side of the comparison: of a moment beside a day, of the day it falls on. */
function sidesOf(
  { as, to }: Pick<Asked, 'as'> & { readonly to: readonly Known[] },
  timeZone: string,
  test: (value: Value, asked: Fragment) => SqlCondition,
): (value: Value) => SqlCondition {
  const type = TYPES[as ?? 'any'] ?? 'text'
  const days = to.filter(({ is }) => is === 'day')
  const rest = to.filter(({ is, value }) => is === 'fixed' && isOf(as, value))
  return (value) =>
    either([
      ...(rest.length === 0 ? [] : [test(value, listed(rest, type))]),
      ...(days.length === 0
        ? []
        : [test(sql`(${value} at time zone ${timeZone}::text)::date`, listed(days, 'date'))]),
    ])
}

const isOneOf =
  (as: ReadAs) =>
  (value: Value, asked: Fragment): SqlCondition =>
    // the options of a field that takes several stand in one array
    as === 'choice' ? sql<boolean>`${value} && ${asked}` : sql<boolean>`${value} = any (${asked})`

const SIGNS: Readonly<Partial<Record<FieldOp, string>>> = { gt: '>', gte: '>=', lt: '<', lte: '<=' }

const inOrder =
  (op: FieldOp, as: ReadAs) =>
  (value: Value, asked: Fragment): SqlCondition => {
    const sign = sql.raw(SIGNS[op] ?? '=')
    // a day is kept as a text; its order is that of the characters, whatever the language of the database is
    return as === 'date'
      ? sql<boolean>`${value} collate "C" ${sign} any (${asked})`
      : sql<boolean>`${value} ${sign} any (${asked})`
  }

/**
 * As keys are compared, and without the joiners: a letter of `from` that has none beside it in `to` is left out. Written
 * out and not asked of qualitek_fold: the database cannot take a function with a search_path of its own apart, and
 * calling it for each of 100,000 records takes longer than the list.
 */
export const foldedText = (text: Fragment): Fragment =>
  sql`translate(${text}, ${sql.lit(FROM + JOINERS)}, ${sql.lit(TO)})`

function hasPart(to: readonly Known[]): (value: Value) => SqlCondition {
  const parts = to
    .filter(({ value }) => isOf('text', value))
    .map(({ value }) => foldKey(withoutJoiners(parameter(value))))
    // to look for nothing finds nothing
    .filter((part) => part !== '')
  return (value) =>
    either(parts.map((part) => sql<boolean>`strpos(${foldedText(value)}, ${part}::text) > 0`))
}

/** Two fields of a record beside each other; beside a day a moment counts as the day it falls on, as in evaluate. */
function besideEachOther(
  { op, as }: Asked,
  to: Beside,
  timeZone: string,
): (value: Value, other: Value) => SqlCondition {
  const sign = sql.raw(SIGNS[op] ?? '=')
  const dayOf = (value: Value, is: ReadAs): Fragment =>
    is === 'date' ? sql`${value}::date` : sql`(${value} at time zone ${timeZone}::text)::date`
  if (as !== to.as)
    return (value, other) => sql<boolean>`${dayOf(value, as)} ${sign} ${dayOf(other, to.as)}`
  if (as === 'choice') return (value, other) => sql<boolean>`${value} && ${other}`
  if (as === 'date') return (value, other) => sql<boolean>`${value} collate "C" ${sign} ${other}`
  return (value, other) => sql<boolean>`${value} ${sign} ${other}`
}

/** What `is` and an order ask of the fields the value is compared with; `empty`: neither has a value. */
function besideOf(
  c: Asked,
  { valuesOf, timeZone }: Pick<ConditionFields, 'valuesOf' | 'timeZone'>,
): (row: string) => readonly SqlCondition[] {
  const values = valuesOf(c.path)
  const asksEmpty = c.op === 'is' || c.op === 'in' || c.op === 'is_not'
  const parts = c.to.flatMap((to) => {
    if (to.is !== 'field') return []
    const [others, test] = [valuesOf(to.path), besideEachOther(c, to, timeZone)]
    return [
      (row: string): SqlCondition => {
        const found =
          values === null || others === null
            ? NEVER
            : values.some(row, (value) => others.some(row, (other) => test(value, other)))
        if (!asksEmpty) return found
        const none = both(values?.empty(row) ?? ALWAYS, others?.empty(row) ?? ALWAYS)
        return either([sql<boolean>`(${none})`, found])
      },
    ]
  })
  return (row) => parts.map((part) => part(row))
}

function askedOf(c: Asked, { valuesOf, timeZone }: ConditionFields): (row: string) => SqlCondition {
  const { op, as } = c
  const values = valuesOf(c.path)
  const to = knownOnly(c.to.filter(({ is }) => is !== 'field'))
  const beside = besideOf(c, { valuesOf, timeZone })
  const some = (test: (value: Value) => SqlCondition): ((row: string) => SqlCondition) =>
    values === null ? () => NEVER : (row) => values.some(row, test)
  if (op === 'is' || op === 'in' || op === 'is_not') {
    const asksEmpty = to.some(({ value }) => value === null)
    const sides = sidesOf({ as, to }, timeZone, isOneOf(as))
    const hasValues = to.some(({ value }) => value !== null)
    return (row) => {
      const empty = values === null ? ALWAYS : values.empty(row)
      const found = either([
        ...(asksEmpty ? [empty] : []),
        ...(hasValues ? [some(sides)(row)] : []),
        ...beside(row),
      ])
      return op === 'is_not' ? sql<boolean>`not ${found}` : found
    }
  }
  if (op === 'contains')
    return some(as === 'text' ? hasPart(to) : sidesOf({ as, to }, timeZone, isOneOf(as)))
  const inTurn = some(sidesOf({ as, to }, timeZone, inOrder(op, as)))
  return to.length === c.to.length ? inTurn : (row) => either([inTurn(row), ...beside(row)])
}

/** Whether a name in `$text` is one of these: `crew` asks for every place of the link, `crew[1]` for one. */
export const isTextAt = (name: Fragment, paths: readonly string[]): SqlCondition =>
  sql<boolean>`(${name} = any (${[...paths]}::text[])
    or split_part(${name}, '[', 1) = any (${[...paths]}::text[]))`

/** The condition on a row of `record`. What cannot be told (`unknown`) is not in the filter of a person. */
export function conditionSql(c: Condition, fields: ConditionFields): (row: string) => SqlCondition {
  switch (c.op) {
    case 'unknown':
      throw new Error('condition: unknown in the filter of a person')
    case 'has_doubt':
      return fields.doubts(c.paths)
    case 'has_text': {
      const texts = fields.texts()
      return (row) => sql<boolean>`(${texts(row)} is not null and exists (
        select from jsonb_object_keys(${texts(row)}) as t(name)
         where ${isTextAt(sql`t.name`, c.paths)}))`
    }
    case 'not': {
      const inner = conditionSql(c.of, fields)
      return (row) => sql<boolean>`not (${inner(row)})`
    }
    case 'all':
    case 'any': {
      const parts = c.of.map((one) => conditionSql(one, fields))
      return (row) => {
        const asked = parts.map((part) => part(row))
        return c.op === 'any' ? either(asked) : sql<boolean>`(${both(...asked)})`
      }
    }
    default:
      return askedOf(c, fields)
  }
}

/** The condition of a view with the day it is on the site in the place of `today`. */
export function onDay(c: Condition, today: string): Condition {
  switch (c.op) {
    case 'unknown':
    case 'has_text':
    case 'has_doubt':
      return c
    case 'not':
      return { op: 'not', of: onDay(c.of, today) }
    case 'all':
    case 'any':
      return { op: c.op, of: c.of.map((one) => onDay(one, today)) }
    default: {
      const day: Operand =
        c.as === 'datetime' ? { is: 'day', value: today } : { is: 'fixed', value: today }
      return { ...c, to: c.to.map((one) => (one.is === 'today' ? day : one)) }
    }
  }
}

/** Whether the answer hangs on which day it is somewhere: today, or a day beside a moment. */
export function asksDay(c: Condition): boolean {
  switch (c.op) {
    case 'unknown':
    case 'has_text':
      return false
    // a day that is still to come is one of them
    case 'has_doubt':
      return true
    case 'not':
      return asksDay(c.of)
    case 'all':
    case 'any':
      return c.of.some(asksDay)
    default:
      return c.to.some(({ is }) => is === 'day' || is === 'today')
  }
}
