import type { ReactElement } from 'react'
import type { ProjectMenu, ProjectView } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { hasScreen } from '../modules/ready-views.ts'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { followLink, modulePath } from '../routing/routing.ts'
import { Disclosure } from '../ui/Disclosure.tsx'
import { CheckIcon, ChevronDownIcon, UpDownIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import { firstModuleOf } from './menu-model.ts'
import { ProjectChoices } from './ProjectChoices.tsx'

export interface ProjectSwitcherProps {
  readonly t: Translate
  readonly locale: Locale
  readonly project: ProjectView['project']
  readonly store: AccountsStore
}

/** The name of the open project and of its company account; pressed, the way to another one. */
export function ProjectSwitcher({ t, locale, project, store }: ProjectSwitcherProps): ReactElement {
  const { id, name, accountName } = project
  return (
    <Disclosure
      className="switcher"
      buttonClass="pick"
      label={t('menu_project_button', { project: name, account: accountName })}
      button={
        <>
          <span className="pick-text">
            <span className="pick-name">{name}</span>
            <span className="pick-small">{accountName}</span>
          </span>
          <UpDownIcon />
        </>
      }
    >
      <ProjectChoices t={t} locale={locale} store={store} projectId={id} />
    </Disclosure>
  )
}

export interface DisciplineSwitcherProps {
  readonly t: Translate
  readonly locale: Locale
  readonly projectId: string
  readonly menu: ProjectMenu
  /** The chosen line of work; null when the project has none. */
  readonly discipline: string | null
}

/**
 * The line of work whose modules the menu shows. A single one is only named: there is nothing to
 * choose. Choosing another opens its first module, an ordinary step the back button undoes.
 */
export function DisciplineSwitcher(props: DisciplineSwitcherProps): ReactElement | null {
  const { t, locale, projectId, menu, discipline } = props
  const chosen = menu.disciplines.find(({ id }) => id === discipline)
  if (chosen === undefined) return null
  const name = labelText(chosen.label, locale, chosen.id)
  const text = (
    <span className="pick-text">
      <span className="pick-small">{t('menu_discipline')}</span>{' '}
      <span className="pick-name">{name}</span>
    </span>
  )
  if (menu.disciplines.length === 1) {
    return (
      <p className="pick pick-only" title={name}>
        {text}
      </p>
    )
  }
  return (
    <Disclosure
      className="switcher"
      buttonClass="pick"
      label={t('menu_discipline_button', { name })}
      button={
        <>
          {text}
          <ChevronDownIcon />
        </>
      }
    >
      <ul className="popover-list" aria-label={t('menu_discipline')}>
        {menu.disciplines.flatMap(({ id, label }) => {
          const first = firstModuleOf(menu, id, hasScreen)
          if (first === undefined) return []
          return [
            <li key={id}>
              <a
                className="popover-item"
                href={modulePath(projectId, first.id)}
                aria-current={id === discipline ? 'true' : undefined}
                onClick={followLink}
              >
                <span className="popover-item-text">{labelText(label, locale, id)}</span>
                {id === discipline ? <CheckIcon /> : null}
              </a>
            </li>,
          ]
        })}
      </ul>
    </Disclosure>
  )
}
