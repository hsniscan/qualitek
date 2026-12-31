import { useId, useRef, type ReactElement, type ReactNode } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { MenuModule, ProjectMenu as Menu, ProjectView } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import type { AccountsStore } from '../projects/use-accounts.ts'
import {
  followLink,
  modulePath,
  PATHS,
  projectOperationsPath,
  projectPeoplePath,
  projectRolesPath,
  projectSettingsPath,
  type ProjectPage,
} from '../routing/routing.ts'
import { BrandMark } from '../ui/BrandMark.tsx'
import {
  ChevronLeftIcon,
  ClockIcon,
  PeopleIcon,
  ShieldIcon,
  SignOutIcon,
  SlidersIcon,
} from '../ui/icons.tsx'
import { Placeholder } from '../ui/parts.tsx'
import { labelText } from '../ui/show.ts'
import { initials } from './initials.ts'
import { menuParts } from './menu-model.ts'
import { DisciplineSwitcher, ProjectSwitcher } from './switchers.tsx'
import { useOpenInView } from './use-open-in-view.ts'
import type { SignOut } from './use-sign-out.ts'

export interface ProjectMenuProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly store: AccountsStore
  /** The open project; null while it is being read, or when it could not be. */
  readonly view: ProjectView | null
  readonly loading: boolean
  readonly page: ProjectPage
  readonly discipline: string | null
  readonly signOut: SignOut
  /** Beside the product name: the button that closes the panel on a phone. */
  readonly corner?: ReactNode
}

function MenuItem({
  href,
  current,
  icon,
  name,
}: {
  readonly href: string
  readonly current: boolean
  readonly icon?: ReactNode
  readonly name: string
}): ReactElement {
  return (
    <li>
      <a
        className="menu-item"
        href={href}
        title={name}
        aria-current={current ? 'page' : undefined}
        onClick={followLink}
      >
        {icon}
        <span className="menu-item-name">{name}</span>
      </a>
    </li>
  )
}

interface ModulesProps {
  readonly t: Translate
  readonly locale: Locale
  readonly projectId: string
  readonly menu: Menu
  readonly page: ProjectPage
  readonly discipline: string | null
}

/** The modules open to the person: those of the chosen line of work, then the shared ones. */
function Modules({ t, locale, projectId, menu, page, discipline }: ModulesProps): ReactElement {
  const sharedId = useId()
  const { own, shared } = menuParts(menu, discipline)
  const openModule = page.name === 'projectModule' ? page.moduleId : null
  const items = (modules: readonly MenuModule[]): readonly ReactElement[] =>
    modules.map(({ id, label }) => (
      <MenuItem
        key={id}
        href={modulePath(projectId, id)}
        current={id === openModule}
        name={labelText(label, locale, id)}
      />
    ))
  return (
    <>
      {own.length === 0 ? null : <ul>{items(own)}</ul>}
      {shared.length === 0 ? null : (
        <>
          <p id={sharedId} className="menu-group">
            {t('menu_shared')}
          </p>
          <ul aria-labelledby={sharedId}>{items(shared)}</ul>
        </>
      )}
    </>
  )
}

/** Where the modules stand: they, the reason why there are none, or their place while they load. */
function MenuMiddle(props: ProjectMenuProps): ReactElement | null {
  const { t, user, view, loading, page, discipline } = props
  if (view === null) {
    return loading ? <Placeholder t={t} className="menu-placeholder" /> : null
  }
  const { project, menu } = view
  if (project.setupPending) return <p className="menu-note">{t('menu_setup_pending')}</p>
  if (menu === undefined || menu.modules.length === 0) {
    return <p className="menu-note">{t('menu_empty')}</p>
  }
  return (
    <Modules
      t={t}
      locale={user.locale}
      projectId={project.id}
      menu={menu}
      page={page}
      discipline={discipline}
    />
  )
}

/** The pages every project has. Which of them are open to the person comes with the answer. */
function Management({
  t,
  view,
  page,
}: {
  readonly t: Translate
  readonly view: ProjectView
  readonly page: ProjectPage
}): ReactElement {
  const { project, access } = view
  const readsRecords = Object.values(access.permissions?.actions ?? {}).some((actions) =>
    actions.includes('read'),
  )
  return (
    <ul className="menu-management">
      {readsRecords ? (
        <MenuItem
          href={projectOperationsPath(project.id)}
          current={page.name === 'projectOperations'}
          icon={<ClockIcon />}
          name={t('operations_heading')}
        />
      ) : null}
      {access.peopleLevel === null ? null : (
        <MenuItem
          href={projectPeoplePath(project.id)}
          current={page.name === 'projectPeople'}
          icon={<PeopleIcon />}
          name={t('project_people_heading')}
        />
      )}
      {/* Without a definition there are no roles: the answer has no permissions then. */}
      {(access.permissions?.definition ?? 'none') === 'none' ? null : (
        <MenuItem
          href={projectRolesPath(project.id)}
          current={page.name === 'projectRoles'}
          icon={<ShieldIcon />}
          name={t('roles_heading')}
        />
      )}
      <MenuItem
        href={projectSettingsPath(project.id)}
        current={page.name === 'projectSettings'}
        icon={<SlidersIcon />}
        name={t('settings_heading')}
      />
    </ul>
  )
}

function Person({ t, user, signOut }: ProjectMenuProps): ReactElement {
  const { pending, start } = signOut
  const action = t(pending ? 'sign_out_pending' : 'sign_out')
  return (
    <div className="account" aria-label={t('account_label')} role="group">
      <span className="avatar" aria-hidden="true">
        {initials(user.displayName, user.locale)}
      </span>
      <span
        className="account-name"
        title={[user.displayName, user.email].join(t('list_separator'))}
      >
        {user.displayName}
      </span>
      <button
        type="button"
        className="button-frame button-icon"
        aria-label={action}
        title={action}
        disabled={pending}
        onClick={start}
      >
        <SignOutIcon />
      </button>
    </div>
  )
}

/**
 * The menu of one project, from top to bottom (decision 0017, section 5). On a wide screen it stands
 * beside the page, on a narrow one it fills the panel; it is the same menu in the same order.
 */
export function ProjectMenu(props: ProjectMenuProps): ReactElement {
  const { t, user, store, view, page, discipline, corner } = props
  const modulesRef = useRef<HTMLDivElement>(null)
  // Not before the modules are there: the answer may come after the address.
  useOpenInView(modulesRef, view !== null && page.name === 'projectModule' ? page.moduleId : null)
  return (
    <>
      <div className="menu-head">
        <a className="brand" href={PATHS.home} onClick={followLink}>
          <BrandMark />
          <span className="brand-name">{t('app_title')}</span>
        </a>
        {corner}
      </div>
      {view === null ? (
        <a className="menu-item menu-back" href={PATHS.home} onClick={followLink}>
          <ChevronLeftIcon />
          {t('menu_all_projects')}
        </a>
      ) : (
        <ProjectSwitcher t={t} locale={user.locale} project={view.project} store={store} />
      )}
      {view?.menu === undefined ? null : (
        <DisciplineSwitcher
          t={t}
          locale={user.locale}
          projectId={view.project.id}
          menu={view.menu}
          discipline={discipline}
        />
      )}
      <nav className="menu" aria-label={t('main_menu_label')}>
        <div ref={modulesRef} className="menu-modules">
          <MenuMiddle {...props} />
        </div>
        {view === null ? null : <Management t={t} view={view} page={page} />}
      </nav>
      <Person {...props} />
    </>
  )
}
