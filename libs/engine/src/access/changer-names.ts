/**
 * What those are called who changed the tables of the project. For somebody who may change them too, and for nobody else:
 * the page of the people is open to them, where everybody is named (decision 0031, "6b-2'nin tarifi", Adım 6).
 */
import type { ScopedDb } from '@qualitek/db/query'
import { actorFor } from './actor.ts'
import type { Asker } from './actor.ts'
import { personNames } from './person-names.ts'

/** By the id of the person; one who has no name any more is left out. */
export async function changerNames(
  tx: ScopedDb,
  asker: Omit<Asker, 'seesPeople'>,
  people: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const decide = actorFor({ ...asker, seesPeople: true })
  const actors = people.map((userId) => decide({ userId, partyId: null }))
  return personNames(
    tx,
    actors.flatMap((actor) => ('other' in actor ? [] : [actor])),
  )
}
