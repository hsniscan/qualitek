/**
 * Whom a list may find by a person (decision 0019 §1, "Süzgeç, gösterimin gizlediğini söylemez"). The cell tells
 * somebody of one company only of themselves and of who worked for it (people-of-records.ts); a filter that found the
 * others would say what the cell leaves out. So a person who is not told counts as somebody nobody can ask for: not
 * as an empty value, and as none of those that are looked for.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import { circleOf } from './actor.ts'
import { membersFor, seesOtherParties } from './people-of-records.ts'
import type { ActingReader } from './people-of-records.ts'
import { column, either, inSet, isParty } from './sql-parts.ts'
import type { Condition, InProject } from './sql-parts.ts'

type Id = RawBuilder<string | null>

export interface PeopleInSql {
  /** Who opened the record `alias`. */
  readonly opened: (alias: string) => Id
  /** Who changed it last; null: the row does not say for which company, so that this person may not ask. */
  readonly changed: ((alias: string) => Id) | null
  /** `id`: what a field of a record holds; null stays null. */
  readonly named: (id: Id) => Id
}

/** No id looks like it. */
const OTHER = sql.lit('other')

/** For the records of one type. */
export function peopleInSql(reader: ActingReader, type: string, at: InProject): PeopleInSql {
  const { access, userId, action } = reader
  const { everybody, partyId } = circleOf({
    ...{ access, action },
    seesPeople: seesOtherParties(access, type, action),
  })
  const idIn = (alias: string, name: string): Id => sql<string>`${column(alias, name)}::text`
  if (everybody)
    return {
      opened: (alias) => idIn(alias, 'created_by'),
      changed: (alias) => idIn(alias, 'updated_by'),
      named: (id) => id,
    }
  const toldIf = (id: Id, isMe: Condition, isOurs: (partyId: string) => Condition): Id =>
    sql<string | null>`case when ${either([isMe, ...(partyId === null ? [] : [isOurs(partyId)])])}
      then ${id} else ${OTHER} end`
  return {
    opened: (alias) =>
      toldIf(
        idIn(alias, 'created_by'),
        sql<boolean>`${column(alias, 'created_by')} = ${userId}::uuid`,
        (own) => isParty(alias, 'created_party_id', own),
      ),
    changed: null,
    named: (id) => {
      const told = toldIf(id, sql<boolean>`${id} = ${userId}`, (own) =>
        inSet(id, membersFor(own, at)),
      )
      return sql<string | null>`case when ${id} is not null then ${told} end`
    },
  }
}
