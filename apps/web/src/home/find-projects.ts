import type { Account } from '../api/projects-client.ts'
import type { Locale } from '../messages.ts'
import { shownProjects } from '../projects/project-lists.ts'
import { plain } from '../ui/plain.ts'

/** With more projects than this, the page offers a search (decision 0017, section 3). */
const LIST_WITHOUT_SEARCH = 10

export const countProjects = (accounts: readonly Account[]): number =>
  accounts.reduce((sum, account) => sum + shownProjects(account).length, 0)

export const needsSearch = (accounts: readonly Account[]): boolean =>
  countProjects(accounts) > LIST_WITHOUT_SEARCH

export type FindProjects = (query: string) => readonly Account[] | null

/**
 * The accounts with only the projects that match, or null when nothing is searched for. Every word
 * has to be in the name, the code or the company account of the project. The texts are made once,
 * at the first letter: there may be thousands.
 */
export function projectFinder(accounts: readonly Account[], locale: Locale): FindProjects {
  let texts: ReadonlyMap<string, string> | null = null
  const makeTexts = (): ReadonlyMap<string, string> =>
    new Map(
      accounts.flatMap((account) =>
        shownProjects(account).map(({ id, name, code }) => [
          id,
          plain([name, code ?? '', account.name].join(' '), locale),
        ]),
      ),
    )
  return (query) => {
    const words = plain(query, locale).split(' ').filter(Boolean)
    if (words.length === 0) return null
    const known = (texts ??= makeTexts())
    const matches = ({ id }: { readonly id: string }): boolean => {
      const text = known.get(id) ?? ''
      return words.every((word) => text.includes(word))
    }
    return accounts.flatMap((account) => {
      const projects = shownProjects(account).filter(matches)
      return projects.length === 0 ? [] : [{ ...account, projects }]
    })
  }
}
