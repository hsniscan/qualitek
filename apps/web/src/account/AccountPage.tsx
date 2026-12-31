import { useCallback, useEffect, useRef, useState, type ReactElement, type RefObject } from 'react'
import type { AccountPeopleClient } from '../api/account-people-client.ts'
import type { AuthUser } from '../api/auth-client.ts'
import type { Account, DeletedProject } from '../api/projects-client.ts'
import type { TemplatesClient } from '../api/templates-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { useLoaded } from '../people/use-loaded.ts'
import { markAccountLoaded } from '../perf.ts'
import { BackLink } from '../projects/BackLink.tsx'
import { DeletedProjects, TrashMessages } from '../projects/DeletedProjects.tsx'
import { ACCOUNT_STATUS } from '../projects/labels.ts'
import {
  useAccountClosing,
  type AccountClosed,
  type AccountClosing,
  type CloseClient,
} from '../projects/use-account-closing.ts'
import { useAccount } from '../projects/use-account.ts'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { isUnfilled, useDemoWatch } from '../projects/use-demo.ts'
import {
  DELETED_HEADING,
  useProjectTrash,
  type ProjectTrash,
  type TrashClient,
} from '../projects/use-project-trash.ts'
import type { WriteDesk } from '../session/write-desk.ts'
import { AccountTemplatesSection } from '../templates/AccountTemplatesSection.tsx'
import { documentTitle, useDocumentTitle } from '../ui/document-title.ts'
import { LoadError, PageHeader, Placeholder, StatusTag } from '../ui/parts.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { AccountClosedNote } from './AccountClosedNote.tsx'
import { AccountPeopleSection } from './AccountPeopleSection.tsx'
import { AccountProjects } from './AccountProjects.tsx'
import { CloseAccountDialog } from './CloseAccountDialog.tsx'
import { CloseAccountSection } from './CloseAccountSection.tsx'
import { DeleteDemoDialog } from './DeleteDemoDialog.tsx'
import { DeleteProjectDialog } from './DeleteProjectDialog.tsx'

/** A malformed id, a missing company account and one this person does not own look the same. */
export function AccountNotFound({ t }: { readonly t: Translate }): ReactElement {
  return (
    <>
      <PageHeader title={t('company_account_label')} />
      <AlertBox lines={[t('account_page_not_found')]} />
      <BackLink t={t} />
    </>
  )
}

export interface AccountPageProps {
  readonly t: Translate
  /** The person signed in; their locale is the interface language. */
  readonly user: AuthUser
  readonly client: AccountPeopleClient
  readonly projects: TrashClient & CloseClient & TemplatesClient
  readonly store: AccountsStore
  readonly desk: Pick<WriteDesk, 'drop'>
  readonly accountId: string
  readonly onAccountClosed: (account: AccountClosed) => void
}

/**
 * One company account as its owner sees it: its projects and its people (decision 0017, section 9).
 * The projects are in the list the person came from, so only the people are waited for. One per
 * account: App gives it a key.
 */
export function AccountPage(props: AccountPageProps): ReactElement {
  const { t, store, desk, accountId } = props
  const { state, reload, renew, invalidate } = store
  const account = useAccount(store, accountId)
  // The list still says "owner", but the server does not: ownership ended while they were here.
  const [closed, setClosed] = useState(false)
  const onClosed = useCallback(() => {
    setClosed(true)
    invalidate()
  }, [invalidate])
  const owned = !closed && account?.role === 'owner' ? account : null
  useDocumentTitle(documentTitle(t, owned?.name ?? t('company_account_label')))
  // Held here: what was done is still said when the list cannot be read again afterwards.
  const renewPeopleRef = useRef<() => void>(() => undefined)
  const onChanged = useCallback(() => {
    renewPeopleRef.current()
  }, [])
  const { locale } = props.user
  const trash = useProjectTrash({ t, locale, client: props.projects, store, desk, onChanged })

  const closing = useAccountClosing({
    client: props.projects,
    store,
    voice: trash.voice,
    action: trash.action,
    onClosed: props.onAccountClosed,
  })

  useDemoWatch(owned?.projects.some(isUnfilled) === true, renew)

  if (state.kind === 'error') {
    // Also after a project was deleted or opened again: what was here is known to be out of date.
    return (
      <>
        <BackLink t={t} top />
        <TrashMessages t={t} trash={trash} />
        <LoadError t={t} error={state.error} onRetry={reload} />
      </>
    )
  }
  const gone =
    state.kind === 'ready' ? state.closedAccounts.find(({ id }) => id === accountId) : undefined
  if (gone !== undefined) return <AccountClosedNote t={t} name={gone.name} />
  if (owned !== null) {
    const all = state.kind === 'ready' ? state.deletedProjects : []
    const deleted = all.filter((project) => project.accountId === accountId)
    return (
      <OwnedAccount
        {...props}
        {...{ account: owned, deleted, onClosed, trash, closing, renewPeopleRef }}
      />
    )
  }
  if (closed || account !== undefined) return <AccountNotFound t={t} />
  return (
    <>
      <BackLink t={t} top />
      <Placeholder t={t} className="page-placeholder" />
    </>
  )
}

interface OwnedAccountProps extends AccountPageProps {
  readonly account: Account
  readonly deleted: readonly DeletedProject[]
  readonly onClosed: () => void
  readonly trash: ProjectTrash
  readonly closing: AccountClosing
  /** Set here to what reads the people again. */
  readonly renewPeopleRef: RefObject<() => void>
}

function OwnedAccount(props: OwnedAccountProps): ReactElement {
  const { t, user, client, account, deleted, onClosed, trash, closing, renewPeopleRef } = props
  const { locale } = user
  const status = ACCOUNT_STATUS[account.status]
  const load = useCallback(() => client.accountPeople(account.id), [client, account.id])
  const { loaded, refresh, retry } = useLoaded(load)
  // The people say which projects they are in: a deleted one is not one of them.
  useEffect(() => {
    renewPeopleRef.current = () => {
      void refresh({ keep: true })
    }
  }, [renewPeopleRef, refresh])
  const { asked, ask } = trash
  // Takes the focus once a project has gone there.
  const deletedHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    markAccountLoaded()
  }, [])
  return (
    <>
      <BackLink t={t} top />
      <PageHeader
        title={account.name}
        status={
          account.status === 'active' ? null : (
            <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
          )
        }
      />
      <p className="people-of">{t('account_page_owner')}</p>
      <TrashMessages t={t} trash={trash} />
      <AccountProjects t={t} account={account} onDelete={ask} />
      {account.status === 'active' ? (
        <AccountTemplatesSection
          t={t}
          locale={locale}
          client={props.projects}
          accountId={account.id}
          voice={trash.voice}
          action={trash.action}
        />
      ) : null}
      <AccountPeopleSection
        t={t}
        locale={locale}
        loaded={loaded}
        onRetry={retry}
        account={account}
        onClosed={onClosed}
      />
      {deleted.length === 0 ? null : (
        <SectionCard
          header="strip"
          className="account-part"
          headingId={DELETED_HEADING}
          headingRef={deletedHeading}
          title={t('deleted_projects_heading')}
        >
          <DeletedProjects {...{ t, locale, trash }} projects={deleted} withAccount={false} />
        </SectionCard>
      )}
      {account.status === 'active' ? (
        <CloseAccountSection
          t={t}
          projectCount={account.projects.length}
          pending={trash.action.pending}
          onClose={() => {
            closing.ask(true)
          }}
        />
      ) : null}
      {closing.isAsked ? (
        <CloseAccountDialog
          t={t}
          name={account.name}
          withDeleted={deleted.length > 0}
          pending={trash.action.pending}
          onConfirm={(written) => {
            closing.close(account, written)
          }}
          onCancel={() => {
            closing.ask(false)
          }}
        />
      ) : null}
      {asked === null ? null : asked.isDemo ? (
        <DeleteDemoDialog
          t={t}
          pending={trash.action.pending}
          onConfirm={() => {
            trash.removeDemo(account.id, asked)
          }}
          onCancel={() => {
            ask(null)
          }}
        />
      ) : (
        <DeleteProjectDialog
          key={asked.id}
          t={t}
          locale={locale}
          project={asked}
          people={loaded.kind === 'ready' ? loaded.data : null}
          pending={trash.action.pending}
          onConfirm={(written) => {
            trash.remove(account.id, asked, written)
          }}
          onCancel={() => {
            ask(null)
          }}
        />
      )}
    </>
  )
}
