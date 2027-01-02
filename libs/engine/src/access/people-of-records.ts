/**
 * The people a record names, as the reader is told of them (decision 0019 §7, "Kim başka firmadan"). Whoever sees every
 * record of the type is told of everybody; anybody else of themselves and of who worked for their own company on the
 * day it was done. Where that company is written depends on what the person did:
 *
 *   opened      record.created_party_id
 *   changed     the last operation in which the same person changed the record (operation.actor_party_id)
 *   is named    in a field of the record, which is no work of theirs and has no day: their last membership, ended or not
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { actorFor, nameableId } from './actor.ts'
import type { Actor, Done } from './actor.ts'
import type { SeeAction } from './grant.ts'
import { personNames } from './person-names.ts'
import { both, inProject } from './sql-parts.ts'
import type { Fragment, InProject } from './sql-parts.ts'
import { Told } from './told.ts'
import type { Access } from './types.ts'

export interface PersonAsked {
  readonly userId: string
  readonly did: 'opened' | 'changed' | 'is named'
  /** The record: its id, its type and the company it was opened for. */
  readonly recordId: string
  readonly type: string
  readonly openedFor: string | null
}

export interface Reader {
  readonly access: Access
  readonly userId: string
}
/** With the right the people are told by. */
export interface ActingReader extends Reader {
  readonly action: SeeAction
}

/** Whether the person sees the records of every company of the type, and so knows who works for each (§7). */
export const seesOtherParties = (
  { record }: Access,
  type: string,
  action: SeeAction = 'read',
): boolean => record(type, action)?.permits.some(({ reach }) => reach === 'all') === true

/** The ids, as texts, of whoever is or was last a member for the company: the same question asked by a filter. */
export const membersFor = (partyId: string, at: InProject): Fragment => sql`
  select m.user_id::text from project_member m
   where ${inProject('m', at)} and m.party_id = ${partyId}::uuid`

async function membershipParties(
  tx: ScopedDb,
  userIds: readonly string[],
  at: InProject,
): Promise<ReadonlyMap<string, string | null>> {
  if (userIds.length === 0) return new Map()
  // there is one row for a person, and it stays when the membership ends
  const { rows } = await sql<{ user_id: string; party_id: string | null }>`
    select m.user_id, m.party_id from project_member m
     where ${inProject('m', at)} and m.user_id = any (${userIds}::uuid[])`.execute(tx)
  return new Map(rows.map(({ user_id, party_id }) => [user_id, party_id]))
}

/** Record -> the company of its last change by the person who changed it last. */
async function changedFor(
  tx: ScopedDb,
  asked: readonly PersonAsked[],
  at: InProject,
): Promise<ReadonlyMap<string, string | null>> {
  if (asked.length === 0) return new Map()
  const [records, people] = [asked.map((a) => a.recordId), asked.map((a) => a.userId)]
  // walked back from the newest change of each record, which its index gives in this order
  const { rows } = await sql<{ record_id: string; party_id: string | null }>`
    select a.record_id,
           (select o.actor_party_id from record_change c join operation o on o.id = c.operation_id
             where c.record_id = a.record_id and o.actor_id = a.user_id
               and ${both(inProject('c', at), inProject('o', at))}
             order by c.seq desc limit 1) as party_id
      from unnest(${records}::uuid[], ${people}::uuid[]) a (record_id, user_id)`.execute(tx)
  return new Map(rows.map(({ record_id, party_id }) => [record_id, party_id]))
}

/** By their company only those are asked whose answer hangs on it. */
async function doneBy(
  tx: ScopedDb,
  { access, userId, action }: ActingReader,
  asked: readonly PersonAsked[],
  at: InProject,
): Promise<(a: PersonAsked) => Done> {
  const open = asked.filter((a) => a.userId !== userId && !seesOtherParties(access, a.type, action))
  const named = open.filter(({ did }) => did === 'is named').map((a) => a.userId)
  const parties = await membershipParties(tx, [...new Set(named)], at)
  const changed = await changedFor(
    tx,
    open.filter(({ did }) => did === 'changed'),
    at,
  )
  const partyOf = (a: PersonAsked): string | null => {
    if (a.did === 'opened') return a.openedFor
    return (a.did === 'changed' ? changed.get(a.recordId) : parties.get(a.userId)) ?? null
  }
  return (a) => ({ userId: a.userId, partyId: partyOf(a) })
}

/** What to write in the place of who did something; null: there is nothing to say about the person. */
export async function tellActors(
  tx: ScopedDb,
  actors: readonly Actor[],
): Promise<(actor: Actor) => Told | null> {
  const names = await personNames(
    tx,
    actors.flatMap((actor) => ('other' in actor ? [] : [actor])),
  )
  return (actor) => {
    if ('other' in actor) return new Told(actor)
    const id = nameableId(actor)
    const name = names.get(id)
    return name === undefined ? null : new Told({ id, name })
  }
}

/** What to write in the place of each of them; null: there is nothing to say about the person. */
export async function tellPeople(
  tx: ScopedDb,
  reader: ActingReader,
  asked: readonly PersonAsked[],
  at: InProject,
): Promise<ReadonlyMap<PersonAsked, Told | null>> {
  const done = await doneBy(tx, reader, asked, at)
  const types = new Set(asked.map(({ type }) => type))
  const decide = new Map(
    [...types].map((type) => {
      const seesPeople = seesOtherParties(reader.access, type, reader.action)
      return [type, actorFor({ ...reader, seesPeople })] as const
    }),
  )
  const actors = asked.flatMap((a): readonly (readonly [PersonAsked, Actor])[] => {
    const actor = decide.get(a.type)?.(done(a))
    return actor === undefined ? [] : [[a, actor]]
  })
  const told = await tellActors(
    tx,
    actors.map(([, actor]) => actor),
  )
  return new Map(actors.map(([a, actor]) => [a, told(actor)]))
}
