/**
 * Whose name a person is told (decision 0019 §7, "Kim başka firmadan"). Somebody of another company is that and nothing
 * more: no name, and no id that would be the same in the next answer. The company is that of the day the work was done:
 * who came to us from a competitor did the old work for the competitor.
 */
import type { RecordGrant } from './grant.ts'
import type { Access } from './types.ts'

/**
 * Somebody whose name the person may be told. Made by the decision below alone: the function that reads names (İş 5-3a)
 * asks for one and not for an id, so no name is read without the question. As JSON it says nothing: an answer that
 * forgets to put the name in its place gives no id away.
 */
class NameablePerson {
  readonly #id: string

  constructor(id: string) {
    this.#id = id
  }

  /** What is not one of these throws, also when the compiler was talked out of it. */
  static idOf(person: NameablePerson): string {
    return person.#id
  }
}
export type { NameablePerson }

/** For the function that reads the names, and for nothing else. */
export const nameableId = (person: NameablePerson): string => NameablePerson.idOf(person)

export interface OtherPerson {
  readonly other: true
}
export type Actor = NameablePerson | OtherPerson

const OTHER: OtherPerson = Object.freeze({ other: true })

/** Who did it, and for which company that day (operation.actor_party_id); null: for none, or nobody asked. */
export interface Done {
  readonly userId: string
  readonly partyId: string | null
}

export interface Asker {
  readonly access: Access
  readonly userId: string
  /** Whether the person sees the list of the people of the project, where all of them are named. */
  readonly seesPeople: boolean
}

const readGrants = ({ compiled, record }: Access): readonly RecordGrant<'read'>[] =>
  [...compiled.types.keys()].flatMap((type) => record(type, 'read') ?? [])

/** Whoever sees every record of each type they read has colleagues in every company. */
const seesAll = (grants: readonly RecordGrant[]): boolean =>
  grants.length > 0 && grants.every(({ permits }) => permits.some(({ reach }) => reach === 'all'))

/** The permits for one company are all for that of the person. */
const companyOf = (grants: readonly RecordGrant[]): string | null =>
  grants.flatMap(({ permits }) => permits).find(({ partyId }) => partyId !== null)?.partyId ?? null

/**
 * For what may be about records of several types, such as an operation. Anybody but the two above is told of themselves
 * and of who worked for their own company; of work for no company they are told that it was somebody else.
 */
export function actorFor({ access, userId, seesPeople }: Asker): (done: Done) => Actor {
  const grants = readGrants(access)
  const everybody = seesPeople || seesAll(grants)
  const company = companyOf(grants)
  return (done) => {
    const own = done.userId === userId || (company !== null && done.partyId === company)
    return everybody || own ? new NameablePerson(done.userId) : OTHER
  }
}
