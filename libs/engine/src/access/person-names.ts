/**
 * The names of people. The only file that calls app_project_person_names, which gives the name of anybody of the
 * project: it takes no ids but only people the decision in actor.ts has let through (decision 0019 §7).
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { nameableId } from './actor.ts'
import type { NameablePerson } from './actor.ts'

/** The database takes no more ids at once. */
const AT_ONCE = 1_000

/** By the id of the person; one who never was in the project or its account has none. */
export async function personNames(
  tx: ScopedDb,
  people: Iterable<NameablePerson>,
): Promise<ReadonlyMap<string, string>> {
  const ids = [...new Set([...people].map(nameableId))]
  const names = new Map<string, string>()
  for (let from = 0; from < ids.length; from += AT_ONCE) {
    const { rows } = await sql<{ user_id: string; display_name: string }>`
      select user_id, display_name
        from public.app_project_person_names(${ids.slice(from, from + AT_ONCE)}::uuid[])`.execute(
      tx,
    )
    for (const { user_id, display_name } of rows) names.set(user_id, display_name)
  }
  return names
}
