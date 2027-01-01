/**
 * What a list is put in order by (decision 0019 §1): a choice by its place in the list of options, a party by its name,
 * a link by the key of the record it points to; every other value as itself.
 */
import { sql } from '@qualitek/db/query'
import type { ValueStore } from './stored-sql.ts'
import { storedIn, textAt } from './stored-sql.ts'
import type { FieldStep } from '../../access/linked-values.ts'
import type { PeopleInSql } from '../../access/people-in-sql.ts'
import { column, inProject } from '../../access/sql-parts.ts'
import type { InProject } from '../../access/sql-parts.ts'
import { readField } from '../model/place-field.ts'
import type { RecordField } from '../model/types.ts'

const targetKey: ValueStore['linked'] = (alias) => sql`${column(alias, 'key')}`

/** The order of the values of a field that has one; null: no record has a value there that is shown. */
export function orderIn(own: RecordField, people: PeopleInSql, at: InProject): ValueStore | null {
  const field = readField(own)
  const stored = storedIn(field, people)
  if (stored === null) return null
  const as = (type: string, value: ValueStore['value']): ValueStore => ({
    ...{ ...stored, type: sql.raw(type), value },
  })
  const valueOf = (alias: string, step: FieldStep): ReturnType<ValueStore['value']> =>
    stored.value(alias, step)
  switch (field.type) {
    case 'link':
      return { ...as('text', valueOf), linked: targetKey }
    case 'boolean':
      return as('int', (alias, step) => sql`(${valueOf(alias, step)})::int`)
    case 'choice': {
      const options = [...field.options.keys()]
      // of several the first in the list
      return as(
        'int',
        (alias, step) => sql`(select min(array_position(${options}::text[], o))
          from unnest(${valueOf(alias, step)}) o)`,
      )
    }
    case 'party':
      // looked up in one value that is there before the rows are read; what is no party is not in it
      return as(
        'text',
        (
          alias,
          step,
        ) => sql`((select jsonb_object_agg(p.id, p.name) from party p where ${inProject('p', at)})
          ->> ${textAt(alias, step)})`,
      )
    default:
      return stored
  }
}
