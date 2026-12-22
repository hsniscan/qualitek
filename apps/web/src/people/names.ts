import type { ProjectPeople } from '../api/project-people-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'

/** Names for the keys and ids the lists of a project carry. */
export interface ProjectNames {
  /** The labels of these roles, in the order of the definition. */
  readonly roles: (keys: readonly string[]) => string
  readonly party: (id: string | null) => string
}

export function projectNames(
  { roles, parties }: Pick<ProjectPeople, 'roles' | 'parties'>,
  t: Translate,
  locale: Locale,
): ProjectNames {
  const labels = new Map(roles.map(({ key, label }) => [key, labelText(label, locale, key)]))
  const order = new Map(roles.map(({ key }, index) => [key, index]))
  const partyNames = new Map(parties.map(({ id, name }) => [id, name]))
  const place = (key: string): number => order.get(key) ?? roles.length
  return {
    roles: (keys) =>
      [...keys]
        .sort((a, b) => place(a) - place(b))
        .map((key) => labels.get(key) ?? key)
        .join(t('list_separator')),
    party: (id) => (id === null ? undefined : partyNames.get(id)) ?? t('people_no_party'),
  }
}
