import type {
  AccountPeople,
  AccountPerson,
  AccountPersonProject,
} from '../api/account-people-client.ts'

// What the questions about a person of the company account count and name. The facts themselves
// (owner, active, sole manager, open invitations) come from the server.

/** Where they are a member now, deleted projects too: all of it ends when they leave the account. */
export const activeProjects = ({ projects }: AccountPerson): readonly AccountPersonProject[] =>
  projects.filter((project) => project.active)

/** Where they can work now. */
export const openProjects = (person: AccountPerson): readonly AccountPersonProject[] =>
  activeProjects(person).filter((project) => !project.deleted)

export const projectNamesOf = (projects: readonly AccountPersonProject[]): readonly string[] =>
  projects.map(({ name }) => name)

/** The parties this person works for now, each once. */
export const partyNamesOf = (person: AccountPerson): readonly string[] => [
  ...new Set(openProjects(person).flatMap(({ party }) => (party === null ? [] : [party.name]))),
]

/** Works for a party that is not the main contractor in one of the projects: worth a warning. */
export const isFromOutside = (person: AccountPerson): boolean =>
  openProjects(person).some(({ party }) => party !== null && party.kind !== 'main_contractor')

/** Projects where nobody who may change the roles is left once this person is out. */
export const projectsWithoutManager = (person: AccountPerson): readonly AccountPersonProject[] =>
  activeProjects(person).filter((project) => project.soleManager)

export interface PeopleGroups {
  readonly owners: readonly AccountPerson[]
  readonly members: readonly AccountPerson[]
  /** In no project any more, removed or not. */
  readonly inactive: readonly AccountPerson[]
}

export const groupsOf = ({ people }: AccountPeople): PeopleGroups => ({
  owners: people.filter((person) => person.isOwner),
  members: people.filter((person) => !person.isOwner && person.active),
  inactive: people.filter((person) => !person.isOwner && !person.active),
})
