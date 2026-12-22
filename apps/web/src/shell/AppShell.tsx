import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ApiError } from '../api/contract.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { followLink, PATHS, resolveRoute, useLocation } from '../routing/routing.ts'
import { BrandMark } from '../ui/BrandMark.tsx'
import { GridIcon } from '../ui/icons.tsx'
import { initials } from './initials.ts'

export interface AppShellProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly onSignOut: () => Promise<ApiError | null>
  readonly children?: ReactNode
}

/** The main menu. Modules join it with their own job (decision 0015, section 4). */
function MainMenu({ t }: { readonly t: Translate }): ReactElement {
  const { page } = resolveRoute(useLocation(), 'signedIn')
  return (
    <nav className="menu" aria-label={t('main_menu_label')}>
      <ul>
        <li>
          <a
            className="menu-item"
            href={PATHS.home}
            aria-current={page.name === 'home' ? 'page' : undefined}
            onClick={followLink}
          >
            <GridIcon />
            {t('projects_heading')}
          </a>
        </li>
      </ul>
    </nav>
  )
}

/**
 * The signed-in shell (decision 0015, section 4): a navy frame with the product name, the menu,
 * the person and sign-out, and the page in it. The frame is a column on the left on a wide screen
 * and one row on top on a narrow one; the order in the document is the same for both.
 */
export function AppShell({ t, user, onSignOut, children }: AppShellProps): ReactElement {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  // The message stays in view while the page scrolls, so it must not follow the person to the next
  // page: a new address drops it.
  const location = useLocation()
  const [shownAt, setShownAt] = useState(location)
  if (shownAt !== location) {
    setShownAt(location)
    setError(null)
  }
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const signOut = async (): Promise<void> => {
    setPending(true)
    setError(null)
    const failure = await onSignOut()
    // On success this component unmounts with the session; only a failure needs state,
    // and only while the page is still on screen.
    if (failure !== null && mounted.current) {
      setError(failure)
      setPending(false)
    }
  }

  return (
    <div className="app-shell">
      <header className="frame">
        <a className="brand" href={PATHS.home} onClick={followLink}>
          <BrandMark />
          <span className="brand-name">{t('app_title')}</span>
        </a>
        <MainMenu t={t} />
        <div className="account" aria-label={t('account_label')} role="group">
          <span className="avatar" aria-hidden="true">
            {initials(user.displayName, user.locale)}
          </span>
          <span className="account-name" title={user.displayName}>
            {user.displayName}
          </span>
          <span className="account-email" title={user.email}>
            {user.email}
          </span>
          <button
            type="button"
            className="button-frame"
            disabled={pending}
            onClick={() => {
              void signOut()
            }}
          >
            {t(pending ? 'sign_out_pending' : 'sign_out')}
          </button>
        </div>
      </header>
      <main className="content">
        <FormAlert t={t} error={error} />
        {children}
      </main>
    </div>
  )
}
