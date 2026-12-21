import { useEffect, useMemo, useState, type ReactElement } from 'react'
import type { AuthClient } from './api/auth-client.ts'
import { AuthCardSkeleton, AuthLayout } from './auth/AuthLayout.tsx'
import { LoginPage } from './auth/LoginPage.tsx'
import { RegisterPage } from './auth/RegisterPage.tsx'
import type { HealthState } from './health-client.ts'
import { HomePage } from './home/HomePage.tsx'
import { translator, type Locale } from './messages.ts'
import { markAppReady } from './perf.ts'
import { navigate, resolveRoute, usePath } from './routing/routing.ts'
import { useAuthSession, type BootResult } from './session/use-auth-session.ts'

export interface AppProps {
  readonly client: AuthClient
  /** Started by main.tsx before the first render (see startSession). */
  readonly boot: Promise<BootResult>
  /** Browser language; used until someone signs in. */
  readonly initialLocale: Locale
  readonly loadHealth: () => Promise<HealthState>
}

export function App({ client, boot, initialLocale, loadHealth }: AppProps): ReactElement {
  const session = useAuthSession(client, boot)
  const path = usePath()
  const [pageLocale, setPageLocale] = useState<Locale>(initialLocale)
  const { state } = session
  const locale = state.kind === 'signedIn' ? state.user.locale : pageLocale
  const t = useMemo(() => translator(locale), [locale])
  const route = resolveRoute(path, state.kind)

  useEffect(() => {
    if (route.path !== null && route.path !== path) navigate(route.path, { replace: true })
  }, [route.path, path])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => {
    if (route.page !== 'loading') markAppReady()
  }, [route.page])

  if (state.kind === 'signedIn') {
    return <HomePage t={t} user={state.user} onSignOut={session.signOut} loadHealth={loadHealth} />
  }

  const layout = { t, locale, onLocale: setPageLocale } as const
  if (state.kind === 'loading') {
    return (
      <AuthLayout {...layout} busy>
        <AuthCardSkeleton />
      </AuthLayout>
    )
  }
  return (
    <AuthLayout {...layout}>
      {route.page === 'register' ? (
        <RegisterPage
          t={t}
          client={client}
          locale={locale}
          registrationEnabled={session.registrationEnabled}
          onSignedIn={session.signedIn}
        />
      ) : (
        <LoginPage
          t={t}
          client={client}
          registrationEnabled={session.registrationEnabled}
          notice={state.notice}
          onSignedIn={session.signedIn}
        />
      )}
    </AuthLayout>
  )
}
