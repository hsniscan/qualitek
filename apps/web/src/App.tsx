import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import { AccountNotFound, AccountPage } from './account/AccountPage.tsx'
import type { AuthClient, AuthUser } from './api/auth-client.ts'
import type { ApiError } from './api/contract.ts'
import type { InvitationsClient } from './api/invitations-client.ts'
import type { PeopleClient } from './api/people-client.ts'
import type { ProjectsClient } from './api/projects-client.ts'
import type { RecordsClient } from './api/records-client.ts'
import type { RolesClient } from './api/roles-client.ts'
import type { ViewsClient } from './api/views-client.ts'
import { AuthCardSkeleton, AuthLayout } from './auth/AuthLayout.tsx'
import { LoginPage } from './auth/LoginPage.tsx'
import { RegisterPage } from './auth/RegisterPage.tsx'
import type { HealthState } from './health-client.ts'
import type { KnownProjects } from './grid/write/UnsavedStrip.tsx'
import { HomePage } from './home/HomePage.tsx'
import { InvitePage } from './invite/InvitePage.tsx'
import { useInviteGuard } from './invite/use-invite-guard.ts'
import { translator, type Locale, type MessageKey, type Translate } from './messages.ts'
import { AccountPeopleNotFound, AccountPeoplePage } from './people/AccountPeoplePage.tsx'
import { markAppReady } from './perf.ts'
import { CreateAccountPage } from './projects/CreateAccountPage.tsx'
import { CreateBlocked, NewProjectPage } from './projects/NewProjectPage.tsx'
import { ProjectArea } from './projects/ProjectArea.tsx'
import { ProjectNotFound } from './projects/ProjectNotFound.tsx'
import type { AccountClosed } from './projects/use-account-closing.ts'
import { useAccounts, type AccountsStore } from './projects/use-accounts.ts'
import type { Arrival } from './projects/use-setup.ts'
import {
  accountPath,
  isProjectPage,
  navigate,
  PATHS,
  resolveRoute,
  useLocation,
  type Page,
  type ProjectPage,
  type SessionKind,
} from './routing/routing.ts'
import { useAuthSession, type BootResult } from './session/use-auth-session.ts'
import { useSigningOut } from './session/use-signing-out.tsx'
import { useWriteDesk } from './session/use-write-desk.ts'
import type { WriteDesk } from './session/write-desk.ts'
import { SelectionFrame } from './shell/SelectionFrame.tsx'
import { documentTitle, useDocumentTitle } from './ui/document-title.ts'
import { cancelHeadingFocus, requestHeadingFocus, takeKeptFocus } from './ui/page-heading.tsx'
import type { SignOutAnswer } from './session/use-signing-out.tsx'
import { PageHeader } from './ui/parts.tsx'

export interface AppProps {
  readonly client: AuthClient
  readonly projects: ProjectsClient
  readonly people: PeopleClient
  readonly roles: RolesClient
  readonly views: ViewsClient
  readonly records: RecordsClient
  readonly invitations: InvitationsClient
  /** Started by main.tsx before the first render (see startSession). */
  readonly boot: Promise<BootResult>
  /** Browser language; used until someone signs in. */
  readonly initialLocale: Locale
  readonly loadHealth: () => Promise<HealthState>
}

/** Short names, as in the tab of the page itself; the page says in a sentence what is wrong. */
const NOT_FOUND_TITLE = {
  project: 'project_label',
  projectNew: 'project_new',
  account: 'company_account_label',
  accountPeople: 'account_people_heading',
} as const satisfies Record<Extract<Page, { name: 'notFound' }>['what'], MessageKey>

/** What the tab title names; null for the session check, undefined where the page sets it. */
function titleKey(page: Page): MessageKey | null | undefined {
  switch (page.name) {
    case 'loading':
      return null
    case 'login':
      return 'login_heading'
    case 'register':
      return 'register_heading'
    case 'accountNew':
      return 'account_create'
    case 'projectNew':
      return 'project_new'
    case 'notFound':
      return NOT_FOUND_TITLE[page.what]
    case 'accountPeople':
      return 'account_people_heading'
    case 'invite':
      return 'invite_page_heading'
    case 'home':
    case 'project':
    case 'projectModule':
    case 'projectPeople':
    case 'projectRoles':
    case 'projectOperations':
    case 'projectSettings':
    case 'account':
      return undefined
  }
}

const pageKey = (page: Page, session: SessionKind): string => {
  // The tab of a module is not part of it: choosing one leaves the focus where it is.
  if (page.name === 'projectModule') return `${page.name}:${page.projectId}:${page.moduleId}`
  if (isProjectPage(page)) return `${page.name}:${page.projectId}`
  if (page.name === 'projectNew') return `projectNew:${page.accountId}`
  if (page.name === 'account') return `account:${page.accountId}`
  if (page.name === 'accountPeople') return `accountPeople:${page.accountId}`
  if (page.name === 'notFound') return `notFound:${page.what}`
  // Signing out here keeps the address but swaps the whole frame, focused button included.
  if (page.name === 'invite') return `invite:${session}`
  return page.name
}

/** Focus to the new page's heading when the page changes; not on the first page shown. */
function usePageChangeFocus(page: Page, session: SessionKind): void {
  const key = pageKey(page, session)
  const previous = useRef<string | null>(null)
  // A layout effect: it runs before the new page's own effects, where its heading takes focus.
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = key
    if (before === null) cancelHeadingFocus()
    else if (before !== key && !takeKeptFocus() && before !== 'loading') requestHeadingFocus()
  }, [key])
}

export function App(props: AppProps): ReactElement {
  const { client, boot, initialLocale } = props
  const session = useAuthSession(client, boot)
  const desk = useWriteDesk(props.records, session)
  const location = useLocation()
  const [pageLocale, setPageLocale] = useState<Locale>(initialLocale)
  const { state } = session
  const locale = state.kind === 'signedIn' ? state.user.locale : pageLocale
  const t = useMemo(() => translator(locale), [locale])
  useInviteGuard(state, location)
  const forgetPlace = state.kind === 'signedOut' && state.byChoice === true
  const route = resolveRoute(location, state.kind, { forgetPlace })

  useEffect(() => {
    if (route.redirect !== null && route.redirect !== location) {
      navigate(route.redirect, { replace: true })
    }
  }, [route.redirect, location])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const page = route.page
  usePageChangeFocus(page, state.kind)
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
        desk={desk}
        endSession={session.signOut}
        onOtherPerson={session.confirmPerson}
        onSignInAgain={session.signInAgain}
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
  const { registrationEnabled, formClient, signedIn, recheck } = session
  let body: ReactElement
  switch (page.name) {
    case 'register':
      body = (
        <RegisterPage
          t={t}
          client={formClient}
          locale={locale}
          registrationEnabled={registrationEnabled}
          onSignedIn={signedIn}
          linkQuery={linkQuery}
        />
      )
      break
    case 'invite':
      body = (
        <InvitePage
          t={t}
          locale={locale}
          client={props.invitations}
          visitor={{
            kind: 'signedOut',
            registrationEnabled,
            notice: state.notice,
            onRecheck: recheck,
          }}
        />
      )
      break
    default:
      body = (
        <LoginPage
          t={t}
          client={formClient}
          registrationEnabled={registrationEnabled}
          notice={state.notice}
          onSignedIn={signedIn}
          linkQuery={linkQuery}
        />
      )
  }
  return <AuthLayout {...layout}>{body}</AuthLayout>
}

interface SignedInProps extends AppProps {
  readonly desk: WriteDesk
  /** At the server, whatever is still to be saved. */
  readonly endSession: () => Promise<ApiError | null>
  readonly onSignInAgain: () => void
  readonly t: Translate
  readonly user: AuthUser
  readonly page: Page
  readonly onOtherPerson: () => Promise<void>
}

/** An address whose id cannot be one: said without asking the server. */
function NotFound({
  t,
  what,
}: {
  readonly t: Translate
  readonly what: Extract<Page, { name: 'notFound' }>['what']
}): ReactElement {
  switch (what) {
    case 'project':
      return <ProjectNotFound t={t} />
    case 'accountPeople':
      return <AccountPeopleNotFound t={t} />
    case 'account':
      return <AccountNotFound t={t} />
    case 'projectNew':
      return (
        <div className="form-page">
          <PageHeader title={t('project_new')} />
          <CreateBlocked t={t} />
        </div>
      )
  }
}

/** The page the person was on before this one; null on the first. */
function usePageBefore(page: Page): Page | null {
  const [visit, setVisit] = useState<{ readonly now: Page; readonly before: Page | null }>({
    now: page,
    before: null,
  })
  if (pageKey(visit.now, 'signedIn') === pageKey(page, 'signedIn')) return visit.before
  setVisit({ now: page, before: visit.now })
  return visit.now
}

/** Everything behind sign-in. Mounted only while signed in, so the list goes with the session. */
function SignedIn(props: SignedInProps): ReactElement {
  const { t, user, page, projects, people, roles, views, records, desk } = props
  const store = useAccounts(projects)
  const { locale } = user
  const known = useKnownProjects(store)
  const { signOut: onSignOut, question } = useSigningOut(desk, props.endSession, locale, known)
  const unsaved = <Unsaved {...{ desk, known, locale }} />
  const [arrival, setArrival] = useState<Arrival | null>(null)
  const forgetArrival = useCallback(() => {
    setArrival(null)
  }, [])
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState<AccountClosed | null>(null)
  const forgetClosed = useCallback(() => {
    setClosed(null)
  }, [])
  const onAccountClosed = useCallback((account: AccountClosed) => {
    setClosed(account)
    // A search leaves out the closed accounts.
    setQuery('')
  }, [])
  const from = usePageBefore(page)
  // The pages of one project have its menu around them; everywhere else a project is still to be
  // chosen (decision 0017, section 1).
  return (
    <>
      {isProjectPage(page) ? (
        <ProjectArea
          key={page.projectId}
          {...{ t, user, page, projects, people, roles, views, records, store, arrival, onSignOut }}
          {...{ desk, unsaved }}
          onOtherPerson={props.onOtherPerson}
          onSignInAgain={props.onSignInAgain}
          onArrive={setArrival}
          onArrived={forgetArrival}
        />
      ) : (
        <SelectionFrame t={t} user={user} onSignOut={onSignOut}>
          {unsaved}
          <SelectionPage
            {...props}
            {...{ page, store, from, query, onSignOut }}
            onArrive={setArrival}
            onQuery={setQuery}
            {...{ closed, onAccountClosed }}
            onClosedSaid={forgetClosed}
          />
        </SelectionFrame>
      )}
      {question}
    </>
  )
}

/** The names of the projects, for cells that are not saved in one that is not on the page. */
function useKnownProjects({ state, ensure }: AccountsStore): KnownProjects {
  return useMemo(() => {
    const names =
      state.kind === 'ready'
        ? new Map(state.accounts.flatMap((one) => one.projects.map(({ id, name }) => [id, name])))
        : null
    return { names, onNeeded: ensure }
  }, [state, ensure])
}

function Unsaved({
  desk,
  ...rest
}: {
  readonly desk: WriteDesk
  readonly known: KnownProjects
  readonly locale: Locale
}): ReactElement | null {
  const { kit, stores, shown } = useSyncExternalStore(desk.subscribe, desk.seen)
  if (kit === null || stores === null) return null
  return <kit.UnsavedStrip {...{ stores, shown }} {...rest} />
}

interface SelectionPageProps extends Omit<SignedInProps, 'page'> {
  readonly page: Exclude<Page, ProjectPage>
  readonly onSignOut: () => Promise<SignOutAnswer>
  readonly store: AccountsStore
  readonly onArrive: (arrival: Arrival) => void
  /** The page the person was on before this one; null on the first. */
  readonly from: Page | null
  readonly query: string
  readonly onQuery: (query: string) => void
  readonly closed: AccountClosed | null
  readonly onAccountClosed: (account: AccountClosed) => void
  readonly onClosedSaid: () => void
}

/** The pages before a project is chosen. */
function SelectionPage(props: SelectionPageProps): ReactElement {
  const { t, user, page, onSignOut, projects, people, invitations, loadHealth, store } = props
  const { from, query, onQuery } = props
  const { locale } = user
  switch (page.name) {
    case 'accountNew':
      return <CreateAccountPage t={t} client={projects} store={store} />
    case 'projectNew':
      return (
        <NewProjectPage
          t={t}
          locale={locale}
          client={projects}
          store={store}
          accountId={page.accountId}
          cancelTo={
            from?.name === 'account' && from.accountId === page.accountId
              ? accountPath(page.accountId)
              : PATHS.home
          }
          onArrive={props.onArrive}
        />
      )
    case 'account':
      return (
        <AccountPage
          key={page.accountId}
          t={t}
          user={user}
          client={people}
          projects={projects}
          store={store}
          desk={props.desk}
          accountId={page.accountId}
          onAccountClosed={props.onAccountClosed}
        />
      )
    case 'accountPeople':
      return (
        <AccountPeoplePage
          key={page.accountId}
          t={t}
          user={user}
          client={people}
          store={store}
          accountId={page.accountId}
        />
      )
    case 'invite':
      return (
        <InvitePage
          t={t}
          locale={locale}
          client={invitations}
          visitor={{ kind: 'signedIn', user, onSignOut, onAccepted: store.invalidate }}
        />
      )
    case 'notFound':
      return <NotFound t={t} what={page.what} />
    default:
      return (
        <HomePage
          {...{ t, user, store, desk: props.desk, client: projects, query, onQuery, loadHealth }}
          closed={props.closed}
          onClosedSaid={props.onClosedSaid}
        />
      )
  }
}
