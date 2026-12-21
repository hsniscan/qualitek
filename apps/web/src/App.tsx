import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react'
import type { AuthClient, AuthUser } from './api/auth-client.ts'
import type { ApiError } from './api/contract.ts'
import type { ProjectsClient } from './api/projects-client.ts'
import { AuthCardSkeleton, AuthLayout } from './auth/AuthLayout.tsx'
import { LoginPage } from './auth/LoginPage.tsx'
import { RegisterPage } from './auth/RegisterPage.tsx'
import type { HealthState } from './health-client.ts'
import { HomePage } from './home/HomePage.tsx'
import { translator, type Locale, type MessageKey, type Translate } from './messages.ts'
import { markAppReady } from './perf.ts'
import { CreateAccountPage } from './projects/CreateAccountPage.tsx'
import { CreateBlocked, NewProjectPage } from './projects/NewProjectPage.tsx'
import { ProjectNotFound, ProjectPage } from './projects/ProjectPage.tsx'
import { useAccounts } from './projects/use-accounts.ts'
import type { InstallAttempt } from './projects/use-setup.ts'
import { navigate, resolveRoute, useLocation, type Page } from './routing/routing.ts'
import { useAuthSession, type BootResult } from './session/use-auth-session.ts'
import { AppShell } from './shell/AppShell.tsx'
import { documentTitle, useDocumentTitle } from './ui/document-title.ts'
import { cancelHeadingFocus, requestHeadingFocus } from './ui/page-heading.tsx'
import { PageHeader } from './ui/parts.tsx'

export interface AppProps {
  readonly client: AuthClient
  readonly projects: ProjectsClient
  /** Started by main.tsx before the first render (see startSession). */
  readonly boot: Promise<BootResult>
  /** Browser language; used until someone signs in. */
  readonly initialLocale: Locale
  readonly loadHealth: () => Promise<HealthState>
}

/** What the tab title names; null for the session check, undefined where the page sets it. */
function titleKey(page: Page): MessageKey | null | undefined {
  switch (page.name) {
    case 'loading':
      return null
    case 'login':
      return 'login_heading'
    case 'register':
      return 'register_heading'
    case 'home':
      return 'projects_heading'
    case 'accountNew':
      return 'account_create'
    case 'projectNew':
      return 'project_new'
    case 'notFound':
      return page.what === 'project' ? 'project_not_found' : 'project_new'
    case 'project':
      return undefined
  }
}

const pageKey = (page: Page): string => {
  if (page.name === 'project') return `project:${page.projectId}`
  if (page.name === 'projectNew') return `projectNew:${page.accountId}`
  if (page.name === 'notFound') return `notFound:${page.what}`
  return page.name
}

/** Focus to the new page's heading when the page changes; not on the first page shown. */
function usePageChangeFocus(page: Page): void {
  const key = pageKey(page)
  const previous = useRef<string | null>(null)
  // A layout effect: it runs before the new page's own effects, where its heading takes focus.
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = key
    if (before === null) cancelHeadingFocus()
    else if (before !== key && before !== 'loading') requestHeadingFocus()
  }, [key])
}

export function App(props: AppProps): ReactElement {
  const { client, boot, initialLocale } = props
  const session = useAuthSession(client, boot)
  const location = useLocation()
  const [pageLocale, setPageLocale] = useState<Locale>(initialLocale)
  const { state } = session
  const locale = state.kind === 'signedIn' ? state.user.locale : pageLocale
  const t = useMemo(() => translator(locale), [locale])
  const route = resolveRoute(location, state.kind)

  useEffect(() => {
    if (route.redirect !== null && route.redirect !== location) {
      navigate(route.redirect, { replace: true })
    }
  }, [route.redirect, location])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const page = route.page
  usePageChangeFocus(page)
  const title = titleKey(page)
  useDocumentTitle(title === undefined ? null : documentTitle(t, title === null ? null : t(title)))
  useEffect(() => {
    if (page.name !== 'loading') markAppReady()
  }, [page.name])

  if (state.kind === 'signedIn') {
    // Keyed by the person: another user (sign-in elsewhere, seen on tab return) starts from an
    // empty accounts list and fresh pages.
    return (
      <SignedIn
        key={state.user.id}
        {...props}
        t={t}
        user={state.user}
        page={page}
        onSignOut={session.signOut}
      />
    )
  }

  const layout = { t, locale, onLocale: setPageLocale } as const
  if (state.kind === 'loading') {
    return (
      <AuthLayout {...layout} busy>
        <AuthCardSkeleton />
      </AuthLayout>
    )
  }
  // The query (?next=…) travels with the links between login and register.
  const queryStart = location.indexOf('?')
  const linkQuery = route.redirect === null && queryStart >= 0 ? location.slice(queryStart) : ''
  return (
    <AuthLayout {...layout}>
      {page.name === 'register' ? (
        <RegisterPage
          t={t}
          client={client}
          locale={locale}
          registrationEnabled={session.registrationEnabled}
          onSignedIn={session.signedIn}
          linkQuery={linkQuery}
        />
      ) : (
        <LoginPage
          t={t}
          client={client}
          registrationEnabled={session.registrationEnabled}
          notice={state.notice}
          onSignedIn={session.signedIn}
          linkQuery={linkQuery}
        />
      )}
    </AuthLayout>
  )
}

interface SignedInProps extends AppProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly page: Page
  readonly onSignOut: () => Promise<ApiError | null>
}

/** Everything behind sign-in. Mounted only while signed in, so the list goes with the session. */
function SignedIn({ t, user, page, onSignOut, projects, loadHealth }: SignedInProps): ReactElement {
  const store = useAccounts(projects)
  const [attempt, setAttempt] = useState<InstallAttempt | null>(null)
  const forgetAttempt = useCallback(() => {
    setAttempt(null)
  }, [])
  const { locale } = user
  let body: ReactElement
  switch (page.name) {
    case 'accountNew':
      body = <CreateAccountPage t={t} client={projects} onCreated={store.invalidate} />
      break
    case 'projectNew':
      body = (
        <NewProjectPage
          t={t}
          locale={locale}
          client={projects}
          store={store}
          accountId={page.accountId}
          onInstallFailed={setAttempt}
        />
      )
      break
    case 'project':
      body = (
        <ProjectPage
          key={page.projectId}
          t={t}
          locale={locale}
          client={projects}
          projectId={page.projectId}
          attempt={attempt}
          onAttemptTaken={forgetAttempt}
          onChanged={store.invalidate}
        />
      )
      break
    case 'notFound':
      body =
        page.what === 'project' ? (
          <ProjectNotFound t={t} />
        ) : (
          <div className="form-page">
            <PageHeader title={t('project_new')} />
            <CreateBlocked t={t} />
          </div>
        )
      break
    default:
      body = <HomePage t={t} locale={locale} store={store} loadHealth={loadHealth} />
  }
  return (
    <AppShell t={t} user={user} onSignOut={onSignOut}>
      {body}
    </AppShell>
  )
}
