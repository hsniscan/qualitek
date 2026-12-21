import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ApiError } from '../api/contract.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { followLink, PATHS } from '../routing/routing.ts'

export interface AppShellProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly onSignOut: () => Promise<ApiError | null>
  readonly children?: ReactNode
}

/**
 * The signed-in frame: top bar (product, name, email, sign out) and the page below it. The
 * module menu of the application shell job replaces this later.
 */
export function AppShell({ t, user, onSignOut, children }: AppShellProps): ReactElement {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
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
      <header className="top-bar">
        <a className="brand" href={PATHS.home} onClick={followLink}>
          {t('app_title')}
        </a>
        <div className="account" aria-label={t('account_label')} role="group">
          <span className="account-name" title={user.displayName}>
            {user.displayName}
          </span>
          <span className="account-email" title={user.email}>
            {user.email}
          </span>
          <button
            type="button"
            className="button-secondary"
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
