import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { AccountClosedNote } from '../account/AccountClosedNote.tsx'
import type { AccountPeopleClient } from '../api/account-people-client.ts'
import type { AuthUser } from '../api/auth-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { BackLink } from '../projects/BackLink.tsx'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { navigate, PATHS } from '../routing/routing.ts'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { AccountPeopleView } from './AccountPeopleView.tsx'
import { Announcement } from './parts.tsx'
import { useAccountPeopleActions } from './use-account-people-actions.ts'
import { isClosed, useLoaded } from './use-loaded.ts'

/** A malformed id, a missing company account and one this person does not own look the same. */
export function AccountPeopleNotFound({ t }: { readonly t: Translate }): ReactElement {
  return (
    <>
      <PageHeader title={t('account_people_heading')} />
      <AlertBox lines={[t('account_people_not_found')]} />
      <BackLink t={t} />
    </>
  )
}

export interface AccountPeoplePageProps {
  readonly t: Translate
  /** The person signed in; their locale is the interface language. */
  readonly user: AuthUser
  readonly client: AccountPeopleClient
  /** For the account's name; invalidate() after someone changes their own access. */
  readonly store: AccountsStore
  readonly accountId: string
}

/**
 * Someone took themselves out, but the server only says that this page is not theirs. Going home
 * without a word would let them think that they are out of the projects too.
 */
function NotOwnerNow({ t }: { readonly t: Translate }): ReactElement {
  const alertRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    alertRef.current?.focus()
  }, [])
  return <AlertBox lines={[t('account_people_not_owner_now')]} alertRef={alertRef} />
}

/**
 * Owners of a company account, everyone in its projects and the latest changes; only an owner gets
 * an answer from the server (decision 0013, section 13).
 */
export function AccountPeoplePage(props: AccountPeoplePageProps): ReactElement {
  const { t, user, client, store, accountId } = props
  const { state, ensure, invalidate } = store
  const load = useCallback(() => client.accountPeople(accountId), [client, accountId])
  const { loaded, refresh, retry } = useLoaded(load)
  const [notOwner, setNotOwner] = useState(false)
  const onScreen = useRef(true)
  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
    }
  }, [])
  const actions = useAccountPeopleActions({
    t,
    client,
    accountId,
    self: user.id,
    refresh,
    onLeft: () => {
      invalidate()
      // They may have gone to another page while this ran: they stay where they are now.
      if (onScreen.current) navigate(PATHS.home)
    },
    onNotOwner: () => {
      invalidate()
      setNotOwner(true)
    },
  })
  const closed = notOwner || (loaded.kind === 'error' && isClosed(loaded.error.code))

  useEffect(() => {
    ensure()
  }, [ensure, state.kind])
  const account =
    state.kind === 'ready' ? (state.accounts.find(({ id }) => id === accountId) ?? null) : null
  // The server still tells its owners who is in it, but nobody can be changed there.
  const gone =
    state.kind === 'ready' ? state.closedAccounts.find(({ id }) => id === accountId) : undefined
  if (gone !== undefined) return <AccountClosedNote t={t} name={gone.name} />

  let body: ReactElement
  if (notOwner) body = <NotOwnerNow t={t} />
  else if (loaded.kind === 'loading') body = <Placeholder t={t} className="list-placeholder" />
  else if (loaded.kind === 'ready') {
    body = (
      <AccountPeopleView
        t={t}
        user={user}
        people={loaded.data}
        account={account}
        actions={actions}
      />
    )
  } else if (closed) body = <AlertBox lines={[t('account_people_not_found')]} />
  else body = <LoadError t={t} error={loaded.error} onRetry={retry} />

  // The heading keeps its place in every state, and with it the focus.
  return (
    <>
      <BackLink t={t} top accountId={closed ? null : accountId} />
      <PageHeader title={t('account_people_heading')} />
      {/* There before the name is, so that nothing moves when it arrives. */}
      {closed ? null : <p className="people-of">{account?.name}</p>}
      <Announcement said={actions.voice.said} />
      {body}
    </>
  )
}
