import type { ReactElement } from 'react'
import type { AccountPeopleClient } from '../api/account-people-client.ts'
import type { AuthUser } from '../api/auth-client.ts'
import type { Translate } from '../messages.ts'
import { BackLink } from '../projects/ProjectPage.tsx'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { PageHeader } from '../ui/parts.tsx'

/** A malformed id, a missing company account and one this person does not own look the same. */
export function AccountPeopleNotFound({ t }: { readonly t: Translate }): ReactElement {
  return (
    <>
      <PageHeader title={t('account_people_not_found')} />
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
 * Owners of a company account and everyone in its projects (decision 0013, section 13). The
 * screen comes with 3d-4a; nothing links here until then.
 */
export function AccountPeoplePage({ t }: AccountPeoplePageProps): ReactElement {
  return (
    <>
      <PageHeader title={t('account_people_heading')} />
      <p className="muted">{t('page_being_prepared')}</p>
    </>
  )
}
