/**
 * What a write has to know of the database (decision 0019 §4 step 5): read once for all its records, after they are
 * locked and in statements of their own. How many statements there are does not hang on the number of records.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { Grant } from '../../access/grant.ts'
import { coversRow } from '../../access/row-filter.ts'
import { both, inProject, isLive, NEVER } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import { baseOf } from '../model/ground.ts'
import type { RecordWriter } from './writer.ts'

/** A record of the project whose id the request names. */
export interface KnownRecord {
  readonly type: string
  readonly key: string
  /** Not deleted, and the person sees it as the target of a link. */
  readonly isSeen: boolean
  /** Of a type whose key begins with a link: the record it stands on. */
  readonly standsOn: string | null
}

export interface KnownPerson {
  readonly roles: readonly string[]
  readonly partyId: string | null
}

export interface Facts {
  readonly records: ReadonlyMap<string, KnownRecord>
  /** Party -> its key. */
  readonly parties: ReadonlyMap<string, string>
  /** Those of them a record may name anew: a closed one is only read where it stands (decision 0034 §4). */
  readonly openParties: ReadonlySet<string>
  /** Active members. */
  readonly people: ReadonlyMap<string, KnownPerson>
}

export interface FactsAsked {
  readonly records: readonly string[]
  readonly parties: readonly string[]
  readonly people: readonly string[]
}

/** Whether a grant of the person covers the row `alias`, whatever its type is; there is one grant for each type. */
export function coveredBy(
  { access, at }: Pick<RecordWriter, 'access' | 'at'>,
  grantOf: (type: string) => Grant | null,
  alias: string,
): Condition {
  const cases = [...access.compiled.types.keys()].flatMap((type) => {
    const grant = grantOf(type)
    return grant === null ? [] : [sql`when ${type} then ${coversRow(grant, alias, at)}`]
  })
  if (cases.length === 0) return NEVER
  return both(
    isLive(alias),
    sql<boolean>`case ${sql.ref(`${alias}.type`)} ${sql.join(cases, sql` `)} else false end`,
  )
}

export async function knownRecords(
  tx: ScopedDb,
  writer: Pick<RecordWriter, 'access' | 'models' | 'at' | 'userId'>,
  ids: readonly string[],
): Promise<Facts['records']> {
  if (ids.length === 0) return new Map()
  const { access, models, at } = writer
  const seen = coveredBy(writer, (type) => access.reference(type), 't')
  const bases = [...models.types].flatMap(([type, model]) => {
    const base = baseOf(model)
    return base === null ? [] : [sql`when ${type} then ${base.field}`]
  })
  const base = bases.length === 0 ? sql`null` : sql`case t.type ${sql.join(bases, sql` `)} end`
  const { rows } = await sql<KnownRecord & { id: string }>`
    select t.id, t.type, t.key, coalesce(${seen}, false) as "isSeen",
           (select l.to_id from record_link l
             where l.from_id = t.id and l.field = ${base} and ${both(inProject('l', at), isLive('l'))}
             limit 1) as "standsOn"
      from record t where t.id = any (${ids}::uuid[]) and ${inProject('t', at)}`.execute(tx)
  return new Map(rows.map(({ id, ...known }) => [id, known]))
}

/**
 * Until the transaction ends none of these is closed (0046_party_close.sql). For whoever writes a record that names
 * them, before the facts are read: a statement of its own.
 */
export async function holdParties(tx: ScopedDb, ids: readonly string[]): Promise<void> {
  if (ids.length > 0) await sql`select app_parties_hold(${ids}::uuid[])`.execute(tx)
}

async function knownParties(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<Pick<Facts, 'parties' | 'openParties'>> {
  if (ids.length === 0) return { parties: new Map(), openParties: new Set() }
  const { rows } = await sql<{ id: string; key: string; isOpen: boolean }>`
    select p.id, p.key, p.closed_at is null as "isOpen" from party p where p.id = any (${ids}::uuid[]) and ${inProject('p', at)}`.execute(
    tx,
  )
  return {
    parties: new Map(rows.map(({ id, key }) => [id, key])),
    openParties: new Set(rows.flatMap(({ id, isOpen }) => (isOpen ? [id] : []))),
  }
}

async function knownPeople(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<Facts['people']> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<KnownPerson & { id: string }>`
    select m.user_id as id, m.role_keys as roles, m.party_id as "partyId" from project_member m
     where m.user_id = any (${ids}::uuid[]) and m.active and ${inProject('m', at)}`.execute(tx)
  return new Map(rows.map(({ id, ...person }) => [id, person]))
}

const once = (ids: readonly string[]): readonly string[] => [...new Set(ids)]

export async function readFacts(
  tx: ScopedDb,
  writer: RecordWriter,
  { records, parties, people }: FactsAsked,
): Promise<Facts> {
  return {
    records: await knownRecords(tx, writer, once(records)),
    ...(await knownParties(tx, writer, once(parties))),
    people: await knownPeople(tx, writer, once(people)),
  }
}
