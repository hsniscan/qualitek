import type { ApiError, InstallProblem } from '../api/contract.ts'
import { rejectedLines } from '../templates/template-text.ts'
import { errorText, type ErrorWording } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'

// Words for installing and undoing (decision 0012, sections 6 and 9).

/** General codes that say something more exact here. */
const WORDING: ErrorWording = {
  forbidden: 'install_forbidden',
  not_found: 'project_not_found',
  conflict: 'install_conflict',
}

interface Labelled {
  readonly id: string
  readonly label: Readonly<Record<string, string>>
}

/** A package's label in the interface language; its id when it has none. */
export const packageLabel = ({ id, label }: Labelled, locale: Locale): string =>
  labelText(label, locale, id)

export type PackageName = (id: string) => string

export function packageNames(packages: readonly Labelled[], locale: Locale): PackageName {
  const names = new Map(packages.map((item) => [item.id, packageLabel(item, locale)]))
  return (id) => names.get(id) ?? id
}

export const joinNames = (t: Translate, names: readonly string[]): string =>
  names.join(t('list_separator'))

function problemText(t: Translate, problem: InstallProblem, name: PackageName): string {
  switch (problem.code) {
    case 'requirement_missing':
      return t('install_requirement_missing', {
        package: name(problem.package),
        requires: name(problem.requires),
      })
    case 'major_mismatch':
      return t('install_major_mismatch', {
        package: name(problem.package),
        requires: name(problem.requires),
        major: problem.major,
        found: problem.found,
      })
    case 'id_collision':
      return t('install_id_collision', {
        package: name(problem.package),
        id: problem.id,
        section: problem.section,
        installedBy: name(problem.installedBy),
      })
    case 'field_collision':
      return t('install_field_collision', {
        package: name(problem.package),
        recordType: problem.recordType,
        fields: joinNames(t, problem.fields),
      })
    case 'no_admin_role':
      return t('install_no_admin_role')
    case 'definition_too_large':
    case 'invalid_definition':
      return t('error_install_rejected')
  }
}

/** One sentence per reason; a single one for every other failure. */
export function installErrorLines(
  t: Translate,
  error: ApiError,
  name: PackageName,
): readonly string[] {
  if (error.code === 'template_rejected') return rejectedLines(t, error)
  const problems = error.problems ?? []
  if (problems.length === 0) return [errorText(t, error, WORDING)]
  return [...new Set(problems.map((problem) => problemText(t, problem, name)))]
}
