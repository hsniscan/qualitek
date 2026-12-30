import { useCallback, useState, type ReactElement, type ReactNode } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ProjectView } from '../api/projects-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { SignOutAnswer } from '../session/use-signing-out.tsx'
import type { Translate } from '../messages.ts'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { useLocation, type ProjectPage } from '../routing/routing.ts'
import { MenuIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import { MenuPanel } from './MenuPanel.tsx'
import { ProjectMenu } from './ProjectMenu.tsx'
import { useSignOut } from './use-sign-out.ts'

export interface ProjectShellProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly store: AccountsStore
  /** The open project; null while it is being read, or when it could not be. */
  readonly view: ProjectView | null
  readonly loading: boolean
  readonly page: ProjectPage
  /** The line of work the menu shows, if the project has any. */
  readonly discipline: string | null
  /** Over the page, on every page of the project. */
  readonly banner: ReactNode
  readonly onSignOut: () => Promise<SignOutAnswer>
  readonly children: ReactNode
}

/** On a phone the row on top says where one is: the menu is not in sight. */
function Where({ t, user, view, discipline }: ProjectShellProps): ReactElement | null {
  if (view === null) return null
  const { name, accountName } = view.project
  const chosen = view.menu?.disciplines.find(({ id }) => id === discipline)
  const chosenName = chosen === undefined ? [] : [labelText(chosen.label, user.locale, chosen.id)]
  const under = [accountName, ...chosenName].join(t('list_separator'))
  return (
    <p className="bar-where" title={[name, under].join(t('list_separator'))}>
      <span className="pick-name">{name}</span> <span className="pick-small">{under}</span>
    </p>
  )
}

/**
 * Around every page of a project (decision 0017, sections 1, 5 and 11): its menu on the left, or on
 * a narrow screen a row with the button that opens it, and the page.
 */
export function ProjectShell(props: ProjectShellProps): ReactElement {
  const { t, view, onSignOut, banner, children, ...rest } = props
  const signOut = useSignOut(onSignOut)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => {
    setOpen(false)
  }, [])
  // The back button leads to another page, and the panel does not cover that.
  const location = useLocation()
  const [shownAt, setShownAt] = useState(location)
  if (shownAt !== location) {
    setShownAt(location)
    setOpen(false)
  }
  const menu = { ...rest, t, view, signOut }
  return (
    <div className="app-shell">
      <header className="bar">
        <button
          type="button"
          className="button-frame button-link"
          aria-haspopup="dialog"
          onClick={() => {
            setOpen(true)
          }}
        >
          <MenuIcon />
          {t('menu_open')}
        </button>
        <Where {...props} />
      </header>
      <header className="frame">
        <ProjectMenu {...menu} />
      </header>
      {open ? <MenuPanel {...menu} onClose={close} /> : null}
      <main className="content">
        <FormAlert t={t} error={signOut.error} />
        {view?.project.status === 'archived' ? (
          <p className="archived-strip">{t('menu_project_archived')}</p>
        ) : null}
        {banner}
        {children}
      </main>
    </div>
  )
}
