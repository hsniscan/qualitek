import { useEffect, useLayoutEffect, useMemo, useState, type ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { PeopleClient } from '../api/people-client.ts'
import type { MenuModule, ProjectsClient, ProjectView } from '../api/projects-client.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { RolesClient } from '../api/roles-client.ts'
import type { ViewsClient } from '../api/views-client.ts'
import type { SignOutAnswer } from '../session/use-signing-out.tsx'
import type { WriteDesk } from '../session/write-desk.ts'
import type { createImportActs } from '../import/ImportActs.tsx'
import type { Translate } from '../messages.ts'
import { ModulePage } from '../modules/ModulePage.tsx'
import { READY_VIEWS } from '../modules/ready-views.ts'
import { OperationsPage } from '../operations/OperationsPage.tsx'
import { ProjectPeoplePage } from '../people/ProjectPeoplePage.tsx'
import { markProjectLoaded } from '../perf.ts'
import { RolesPage } from '../roles/RolesPage.tsx'
import { moveOn } from '../routing/move-on.ts'
import { projectPath, type ProjectPage } from '../routing/routing.ts'
import { chosenDiscipline } from '../shell/menu-model.ts'
import { ProjectShell } from '../shell/ProjectShell.tsx'
import { SelectionFrame } from '../shell/SelectionFrame.tsx'
import { documentTitle, useDocumentTitle } from '../ui/document-title.ts'
import { useLate } from '../ui/use-late.ts'
import { requestHeadingFocus } from '../ui/page-heading.tsx'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { labelText } from '../ui/show.ts'
import { DemoBanner, DemoRestartDialog, DemoUnanswered, DemoUnfilled } from './DemoBanner.tsx'
import { ProjectNotFound } from './ProjectNotFound.tsx'
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx'
import { ProjectStartPage } from './ProjectStartPage.tsx'
import type { AccountsStore } from './use-accounts.ts'
import { isUnfilled, useDemoOpening, useDemoWatch, type DemoOpening } from './use-demo.ts'
import { useProject, type ProjectStore } from './use-project.ts'
import type { Arrival } from './use-setup.ts'

export interface ProjectAreaProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly page: ProjectPage
  readonly projects: ProjectsClient
  readonly people: PeopleClient
  readonly roles: RolesClient
  readonly views: ViewsClient
  readonly records: RecordsClient
  readonly store: AccountsStore
  readonly arrival: Arrival | null
  readonly onArrive: (arrival: Arrival) => void
  readonly onArrived: () => void
  readonly onSignOut: () => Promise<SignOutAnswer>
  /** An answer was for somebody else: asks who is signed in now. */
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
  readonly desk: WriteDesk
  /** Over the page: what is not saved elsewhere. */
  readonly unsaved: ReactElement | null
}

const openModule = (view: ProjectView | null, moduleId: string): MenuModule | undefined =>
  view?.menu?.modules.find(({ id }) => id === moduleId)

/** What the tab is called: the same short thing as the heading of the page. */
function titleOf({ t, user, page }: ProjectAreaProps, view: ProjectView | null): string {
  // Whatever page was asked for, this is what stands there.
  if (view !== null && isUnfilled(view.project)) return view.project.name
  switch (page.name) {
    case 'projectPeople':
      return t('project_people_heading')
    case 'projectRoles':
      return t('roles_heading')
    case 'projectOperations':
      return t('operations_heading')
    case 'projectSettings':
      return t('settings_heading')
    case 'project':
      return view?.project.name ?? t('project_label')
    case 'projectModule': {
      // Not read yet: whether there is such a section is not known.
      if (view === null) return t('project_label')
      const module = openModule(view, page.moduleId)
      const isThere =
        module !== undefined &&
        (page.viewId === null || module.views.some(({ id }) => id === page.viewId))
      return isThere ? labelText(module.label, user.locale, module.id) : t('module_label')
    }
  }
}

/**
 * The line of work the menu shows: that of the open module. On a shared module and on the pages of
 * the program it is the last one, kept in memory; the first after a reload (decision 0017, section 5).
 */
function useDiscipline(view: ProjectView | null, page: ProjectPage): string | null {
  const [last, setLast] = useState<string | null>(null)
  const module = page.name === 'projectModule' ? openModule(view, page.moduleId) : undefined
  const own = module?.discipline ?? null
  if (own !== null && own !== last) setLast(own)
  return chosenDiscipline(view?.menu, own ?? last)
}

/** It was open a moment ago: the focus went with the page, and goes on from here. */
function ProjectClosed({
  t,
  opening,
}: {
  readonly t: Translate
  readonly opening: DemoOpening
}): ReactElement {
  // A layout effect: it runs before the heading looks whether the focus is asked for.
  useLayoutEffect(requestHeadingFocus, [])
  return opening.isUnanswered ? (
    <DemoUnanswered t={t} opening={opening} />
  ) : (
    <ProjectNotFound t={t} />
  )
}

const loadImportActs = (): Promise<typeof createImportActs> =>
  import('../import/ImportActs.tsx').then((loaded) => loaded.createImportActs)
const NEAR = { isNear: true, isWanted: false } as const
const letGo = (): void => undefined

/** "Son işlemler", with what an upload can still be asked for (decision 0034 §9). */
function Operations({
  t,
  user,
  view,
  clients: { projects, records, views },
  onOtherPerson,
}: Pick<ProjectAreaProps, 't' | 'user' | 'onOtherPerson'> & {
  readonly view: ProjectView
  readonly clients: Pick<ProjectAreaProps, 'projects' | 'records' | 'views'>
}): ReactElement {
  const { project, menu } = view
  // It comes after the list: the first page does not carry what an upload is told in.
  const { part: actsOf } = useLate(loadImportActs, NEAR, letGo)
  const importActs = useMemo(
    () =>
      actsOf?.({
        ...{ t, records, views, locale: user.locale, person: user.id },
        ...{ projectId: project.id, timeZone: project.timezone },
        tables: (menu?.modules ?? []).flatMap((module) =>
          module.views.filter(({ type }) => READY_VIEWS.has(type)).map(({ id }) => id),
        ),
      }),
    [actsOf, t, records, views, user.locale, user.id, project.id, project.timezone, menu],
  )
  return (
    <OperationsPage
      {...{ t, user, project, onOtherPerson }}
      {...(importActs === undefined ? {} : { importActs })}
      clients={{ projects, records }}
    />
  )
}

/** The page in the shell, once it is known what the project is. */
function Body(
  props: ProjectAreaProps & { readonly record: ProjectStore; readonly view: ProjectView | null },
): ReactElement {
  const { t, user, page, record, view, projects, people, roles, store } = props
  const { loaded, renew, refresh, retry } = record
  const { projectId } = page
  // Modules and roles come with the packages: without them the project is entered anew.
  const closed =
    view?.project.setupPending === true &&
    (page.name === 'projectModule' ||
      page.name === 'projectRoles' ||
      page.name === 'projectOperations')
  useEffect(() => {
    if (closed) moveOn(projectPath(projectId))
  }, [closed, projectId])

  if (loaded.kind === 'error') {
    return (
      <>
        <PageHeader title={t('project_label')} />
        <LoadError
          t={t}
          error={loaded.error}
          onRetry={() => {
            // The heading here leaves too: the one of the page that comes takes the focus on.
            requestHeadingFocus()
            retry()
          }}
        />
      </>
    )
  }
  const own = { t, user, projectId, project: view?.project ?? null, renewProject: renew }
  // These two ask for what they show beside the project, not after it.
  if (page.name === 'projectPeople') {
    return <ProjectPeoplePage {...own} client={people} inviting={page.inviting} />
  }
  if (page.name === 'projectRoles' && !closed) return <RolesPage {...own} client={roles} />
  if (view === null || closed) return <Placeholder t={t} className="page-placeholder" />

  const { locale } = user
  if (page.name === 'projectOperations') {
    return (
      <Operations
        t={t}
        user={user}
        view={view}
        clients={props}
        onOtherPerson={props.onOtherPerson}
      />
    )
  }
  if (page.name === 'projectModule') {
    const { moduleId, viewId, card } = page
    return (
      <ModulePage
        // One page per module: its heading takes the focus. Another tab is the same page.
        key={moduleId}
        t={t}
        locale={locale}
        clients={props}
        projectId={projectId}
        person={user.id}
        module={openModule(view, moduleId)}
        viewId={viewId}
        card={card}
        onRights={renew}
        onOtherPerson={props.onOtherPerson}
        timeZone={view.project.timezone}
        projectCode={view.project.code}
        onSignInAgain={props.onSignInAgain}
      />
    )
  }
  const { arrival, onArrive, onArrived } = props
  const setup = { t, locale, client: projects, view, refresh, onArrive, onArrived }
  const Page = page.name === 'project' ? ProjectStartPage : ProjectSettingsPage
  return (
    <Page
      {...setup}
      arrival={arrival?.projectId === projectId ? arrival : null}
      onChanged={store.invalidate}
    />
  )
}

const goOn = (projectId: string): void => {
  moveOn(projectPath(projectId))
}

/**
 * Everything inside one project: its record, its menu and the page. One per project: App gives it a
 * key, so another project never starts with what belongs to this one.
 */
export function ProjectArea(props: ProjectAreaProps): ReactElement {
  const { t, user, page, projects, store, onSignOut } = props
  const record = useProject(projects, page.projectId)
  const { loaded } = record
  const view = loaded.kind === 'ready' ? loaded.view : null
  const gone = loaded.kind === 'error' && loaded.error.code === 'not_found'
  const discipline = useDiscipline(view, page)
  useDocumentTitle(
    documentTitle(t, loaded.kind === 'error' ? t('project_label') : titleOf(props, view)),
  )

  const isRead = view !== null
  const [wasRead, setWasRead] = useState(false)
  if (isRead && !wasRead) setWasRead(true)
  useEffect(() => {
    if (isRead) markProjectLoaded()
  }, [isRead])

  const { invalidate } = store
  useEffect(() => {
    // The list may still name the project.
    if (gone) invalidate()
  }, [gone, invalidate])

  const [isAsked, setIsAsked] = useState(false)
  const opening = useDemoOpening({
    client: projects,
    store,
    desk: props.desk,
    locale: user.locale,
    onOpened: goOn,
    // Before the answer is shown: an open dialog would keep the focus away from it.
    onFailed: () => {
      setIsAsked(false)
    },
  })
  const accountId = view?.project.accountId
  const isWaiting = view !== null && isUnfilled(view.project)
  useDemoWatch(isWaiting, record.renew)

  // While another takes its place the project is gone already, and the new one is on its way.
  if (gone && !opening.action.pending) {
    return (
      <SelectionFrame t={t} user={user} onSignOut={onSignOut}>
        {props.unsaved}
        {wasRead ? <ProjectClosed t={t} opening={opening} /> : <ProjectNotFound t={t} />}
      </SelectionFrame>
    )
  }
  if (isWaiting) {
    return (
      <SelectionFrame t={t} user={user} onSignOut={onSignOut}>
        <DemoUnfilled t={t} view={view} opening={opening} />
      </SelectionFrame>
    )
  }
  return (
    <ProjectShell
      t={t}
      user={user}
      store={store}
      view={view}
      loading={loaded.kind === 'loading'}
      page={page}
      discipline={discipline}
      onSignOut={onSignOut}
      banner={
        view?.project.isDemo === true ? (
          <DemoBanner
            t={t}
            view={view}
            opening={opening}
            onAsk={() => {
              setIsAsked(true)
            }}
          />
        ) : null
      }
    >
      {isAsked ? (
        <DemoRestartDialog
          t={t}
          pending={opening.action.pending}
          onConfirm={() => {
            // Known by now: the banner that asks has been shown.
            if (accountId !== undefined) opening.open(accountId, page.projectId)
          }}
          onCancel={() => {
            setIsAsked(false)
          }}
        />
      ) : null}
      {props.unsaved}
      <Body {...props} record={record} view={view} />
    </ProjectShell>
  )
}
