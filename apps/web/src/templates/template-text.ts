import type { ApiError } from '../api/contract.ts'
import type { AccountTemplate, ProjectTemplate } from '../api/templates-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { joinNames, packageLabel } from '../projects/install-text.ts'
import { formatDay } from '../ui/show.ts'

// Sentences about a template (decision 0033, "Ekranlar").

/** Under its name in the project: when it was saved, and by whom where that can be said. */
export function savedText(
  t: Translate,
  { createdAt, createdBy }: ProjectTemplate,
  locale: Locale,
  timeZone: string,
): string {
  const date = formatDay(createdAt, locale, timeZone)
  return createdBy === null ? date : t('template_saved_by', { date, person: createdBy })
}

/** Under its name in the company account: from which project as well. */
export function originText(
  t: Translate,
  { createdAt, createdBy, sourceProjectName: project }: AccountTemplate,
  locale: Locale,
  timeZone: string,
): string {
  const date = formatDay(createdAt, locale, timeZone)
  return createdBy === null
    ? t('template_from', { project, date })
    : t('template_from_by', { project, date, person: createdBy })
}

/** Under the one that is chosen for a new project: what comes with it. */
export function chosenText(
  t: Translate,
  { createdAt, sourceProjectName: project, packages }: AccountTemplate,
  locale: Locale,
  timeZone: string,
): string {
  return t('template_chosen', {
    project,
    date: formatDay(createdAt, locale, timeZone),
    packages: joinNames(
      t,
      packages.map((item) => packageLabel(item, locale)),
    ),
  })
}

const REJECTED: Readonly<Record<string, MessageKey>> = {
  no_admin_role: 'template_no_admin_role',
  definition_too_large: 'template_too_large',
}

/** Why a setup cannot be a template, one sentence per reason (template_rejected). */
export function rejectedLines(t: Translate, { problems = [] }: ApiError): readonly string[] {
  const keys = problems.map(({ code }) => REJECTED[code] ?? 'error_template_rejected')
  return keys.length === 0
    ? [t('error_template_rejected')]
    : [...new Set(keys)].map((key) => t(key))
}
