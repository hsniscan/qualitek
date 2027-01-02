/**
 * Whose name a person is told (decision 0019 §7, "Kim başka firmadan"). Somebody of another company is that and nothing
 * more: no name, and no id that would be the same in the next answer. The company is that of the day the work was done:
 * who came to us from a competitor did the old work for the competitor.
 */
import type { RecordGrant, SeeAction } from './grant.ts'
import { seeGrants } from './read-grants.ts'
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
  /** What is exported tells of nobody whom only another right of the person names (decision 0035 §2). */
  readonly action?: SeeAction
}

/** Whoever sees every record of each type they read has colleagues in every company. */
const seesAll = (grants: readonly RecordGrant[]): boolean =>
  grants.length > 0 && grants.every(({ permits }) => permits.some(({ reach }) => reach === 'all'))

/** The permits for one company are all for that of the person. */
const companyOf = (grants: readonly RecordGrant[]): string | null =>
  grants.flatMap(({ permits }) => permits).find(({ partyId }) => partyId !== null)?.partyId ?? null

export interface Circle {
  /** Whether everybody is told to them by name. */
  readonly everybody: boolean
  /** Otherwise whose work is: that of their own company, beside their own; null: they are of none. */
  readonly partyId: string | null
}

/** Whom the person is told of. Also asked by the filters (people-in-sql.ts): a list must not say more than its cells. */
export function circleOf({ access, seesPeople, action = 'read' }: Omit<Asker, 'userId'>): Circle {
  const grants = seeGrants(access, action)
  return { everybody: seesPeople || seesAll(grants), partyId: companyOf(grants) }
}

/**
 * For what may be about records of several types, such as an operation. Anybody but the two above is told of themselves
 * and of who worked for their own company; of work for no company they are told that it was somebody else.
 */
export function actorFor({ userId, ...asker }: Asker): (done: Done) => Actor {
  const { everybody, partyId } = circleOf(asker)
  return (done) => {
    const own = done.userId === userId || (partyId !== null && done.partyId === partyId)
    return everybody || own ? new NameablePerson(done.userId) : OTHER
  }
}
