import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ApiError } from '../api/contract.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { HealthState } from '../health-client.ts'
import type { Translate } from '../messages.ts'
import { SystemStatus } from './SystemStatus.tsx'

export interface HomePageProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly onSignOut: () => Promise<ApiError | null>
  readonly loadHealth: () => Promise<HealthState>
}

/** Signed-in placeholder; the project list replaces the body in a later job. */
export function HomePage({ t, user, onSignOut, loadHealth }: HomePageProps): ReactElement {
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
        <span className="brand">{t('app_title')}</span>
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
        <h1>{t('home_heading', { name: user.displayName })}</h1>
        <p className="muted">{t('home_placeholder')}</p>
        <SystemStatus locale={user.locale} loadHealth={loadHealth} />
      </main>
    </div>
  )
}
