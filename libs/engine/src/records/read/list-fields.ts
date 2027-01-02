/**
 * The fields a list is filtered and put in order by (decision 0019 §1, §8): whether the person may ask for them, and
 * the rows with their values.
 */
import { sql } from '@qualitek/db/query'
import type { RecordGrant, SeeAction } from '../../access/grant.ts'
import { valueQuery } from '../../access/linked-values.ts'
import type { ValueQuery } from '../../access/linked-values.ts'
import { peopleInSql } from '../../access/people-in-sql.ts'
import type { PeopleInSql } from '../../access/people-in-sql.ts'
import { askedSteps, queryPath } from '../../access/query.ts'
import type { QueryStep } from '../../access/query.ts'
import { both, column } from '../../access/sql-parts.ts'
import type { Condition, Fragment } from '../../access/sql-parts.ts'
import { LIMITS } from '../model/limits.ts'
import { fieldAtPath } from '../model/paths.ts'
import type { RecordField } from '../model/types.ts'
import type { RecordReader } from './load.ts'
import { orderIn } from './order-sql.ts'
import { readsOfData, storedIn } from './stored-sql.ts'

/** A field that may be asked for: how it is reached, and who is told of the people in it. */
export interface AskedField {
  readonly path: string
  readonly steps: readonly QueryStep[]
  readonly field: RecordField
  /** What the definition calls it, as in UNSORTED and UNFILTERED (access/view-definition.ts). */
  readonly type: string
  /** Of the records the field stands on. */
  readonly people: PeopleInSql
  /** A link, or reached through one. */
  readonly linked: boolean
}

type Values = ValueQuery<unknown>

export interface ListFields {
  /** Null: unknown_field, whatever the reason. */
  readonly of: (path: string) => AskedField | null
  /**
   * A field of the row itself, also one that is not seen on every row: whoever asks for it says beside it on which rows
   * it counts (doubts.ts). Null: there is none.
   */
  readonly own: (path: string) => AskedField | null
  /** The values to compare; null: no record has one that is shown. */
  readonly stored: (asked: AskedField) => Values | null
  /** The texts of the record that do not fit their fields (`$text`); null in most records. */
  readonly texts: () => (row: string) => Fragment
  /** The values to put in order. */
  readonly ordered: (asked: AskedField) => Values | null
  /**
   * What stands after `from`: the covered rows as `r` with their id, key and key_match, and with the values asked for
   * so far. So every field is asked for before this, and before a value of one is written into the statement.
   */
  readonly rows: (covered: Condition, asked: () => Condition) => Fragment
}

interface OwnValue {
  readonly name: string
  readonly value: Fragment
  /** How often working it out reads `data`. */
  readonly reads: number
}

/**
 * The rows with the values that were asked for, each worked out once whatever the number of its conditions. `data` is
 * kept compressed and unpacked whole for every field that is read: of 100,000 records that is 400 ms each time, and a
 * filter of 50 conditions took 5 seconds. So it is unpacked once in each row. `offset 0` keeps the database from putting
 * an expression back into every place that names it; it also keeps it from sharing the rows out among its workers, which
 * halves the time of whoever sees every record, so that a single reading of `data` is left where it is asked.
 */
function withValues(covered: Condition, values: readonly OwnValue[]): Fragment {
  const columns = sql`r.id, r.key, r.key_match, r.created_at, r.created_by, r.created_party_id, r.updated_at, r.updated_by`
  const rows = values.some(({ reads }) => reads > 0)
    ? sql`(select ${columns}, r.data || '{}'::jsonb as data from record r where ${covered} offset 0) r`
    : sql`record r where ${covered}`
  const own = values.map(({ name, value }) => sql`${value} as ${sql.id(name)}`)
  return sql`(select r.id, r.key, r.key_match, ${sql.join(own)} from ${rows} offset 0) r`
}

export function listFields<A extends SeeAction>(
  reader: RecordReader,
  grant: RecordGrant<A>,
): ListFields {
  const { access, models, at } = reader
  const asker = { ...reader, action: grant.action }
  const known = new Map<string, AskedField | null>()
  const values = new Map<string, OwnValue>()
  const find = (path: string, steps: readonly QueryStep[] | null): AskedField | null => {
    const found = steps === null ? null : fieldAtPath(models, grant.type, path)
    const type = access.compiled.typeAt(grant.type, path)
    if (steps === null || found === null || type === undefined) return null
    const { field, linked } = found
    // the last step of a path that ends at a link is the record it points to
    const on = steps.findLast((step) => step.path !== null)?.type ?? grant.type
    return {
      ...{ path, steps, field, type, people: peopleInSql(asker, on, at) },
      linked: linked || field.type === 'link',
    }
  }
  const areWorkedOutFirst = (): boolean =>
    [...values.values()].reduce((sum, { reads }) => sum + reads, 0) > 1
  /** Of a field of the row itself the value is a column of `rows`, once they are worked out first. */
  const valuesIn =
    (what: 'stored' | 'ordered', storeOf: typeof orderIn) =>
    ({ path, steps, field, people }: AskedField): Values | null => {
      const store = storeOf(field, people, at)
      const [step, ...rest] = steps
      if (store === null || step === undefined) return null
      const { path: name } = step
      if (rest.length > 0 || name === null) return valueQuery(steps, at, store)
      const key = `${what} ${path}`
      const own = values.get(key) ?? {
        name: `value_${String(values.size)}`,
        value: store.value('r', { ...step, path: name }),
        reads: readsOfData(field),
      }
      values.set(key, own)
      return valueQuery(steps, at, {
        ...store,
        value: (row, asked) =>
          areWorkedOutFirst() ? sql`${column(row, own.name)}` : store.value(row, asked),
      })
    }
  return {
    of: (path) => {
      if (!known.has(path))
        known.set(
          path,
          path.length > LIMITS.path ? null : find(path, queryPath(access, grant, path)),
        )
      return known.get(path) ?? null
    },
    own: (path) => {
      const [step, ...rest] = askedSteps(access.compiled, grant.type, path) ?? []
      return step === undefined || rest.length > 0 ? null : find(path, [{ ...step, grant }])
    },
    stored: valuesIn('stored', (field, people) => storedIn(field, people)),
    ordered: valuesIn('ordered', orderIn),
    texts: () => {
      const inData = (row: string): Fragment => sql`(${column(row, 'data')} -> '$text')`
      const own = values.get('texts') ?? {
        ...{ name: `value_${String(values.size)}`, value: inData('r'), reads: 1 },
      }
      values.set('texts', own)
      return (row) => (areWorkedOutFirst() ? column(row, own.name) : inData(row))
    },
    rows: (covered, asked) =>
      areWorkedOutFirst()
        ? sql`${withValues(covered, [...values.values()])} where ${asked()}`
        : sql`record r where ${both(covered, asked())}`,
  }
}
