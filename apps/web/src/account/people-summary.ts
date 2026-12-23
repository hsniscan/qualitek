import type { AccountPeople, AccountPerson } from '../api/account-people-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { groupsOf, openProjects } from '../people/account-facts.ts'
import { labelText } from '../ui/show.ts'

// What the page of a company account says about its people: the first few, one line each.

const SHOWN = 5

export interface FirstPeople {
  readonly shown: readonly AccountPerson[]
  /** How many more there are on the page of the people. */
  readonly more: number
}

/** The owners, then who is in a project now. */
export function firstPeople(people: AccountPeople): FirstPeople {
  const { owners, members } = groupsOf(people)
  const all = [...owners, ...members]
  return { shown: all.slice(0, SHOWN), more: Math.max(0, all.length - SHOWN) }
}

/** Who a project is closed to when it is deleted: the people in it now and the parties they are of. */
export function crowdOf(
  { people }: AccountPeople,
  projectId: string,
): { readonly people: number; readonly parties: number } {
  const places = people.flatMap(({ projects }) =>
    projects.filter(({ id, active }) => id === projectId && active),
  )
  const parties = new Set(places.flatMap(({ party }) => (party === null ? [] : [party.id])))
  return { people: places.length, parties: parties.size }
}

export interface PersonFacts {
  /** What they are: owner, or their roles; '' for somebody without a role. */
  readonly roles: string
  readonly where: string
}

export function personFacts(person: AccountPerson, t: Translate, locale: Locale): PersonFacts {
  if (person.isOwner) {
    return { roles: t('account_role_owner'), where: t('account_page_all_projects') }
  }
  const projects = openProjects(person)
  const labels = projects.flatMap(({ roles }) =>
    roles.map(({ key, label }) => labelText(label, locale, key)),
  )
  const [first, second] = projects
  return {
    roles: [...new Set(labels)].join(t('list_separator')),
    where:
      second === undefined
        ? (first?.name ?? '')
        : t('account_page_project_count', { n: projects.length }),
  }
}
