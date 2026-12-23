import { useCallback, useEffect, type ReactElement } from 'react'
import type {
  AccountPeople,
  AccountPeopleClient,
  AccountPerson,
} from '../api/account-people-client.ts'
import type { Account } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { PersonRow } from '../people/parts.tsx'
import { isClosed, useLoaded } from '../people/use-loaded.ts'
import { markPeopleLoaded } from '../perf.ts'
import { shownProjects } from '../projects/project-lists.ts'
import { accountPeoplePath } from '../routing/routing.ts'
import { PeopleIcon } from '../ui/icons.tsx'
import { LinkButton, LoadError, Placeholder } from '../ui/parts.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { firstPeople, personFacts } from './people-summary.ts'

export interface AccountPeopleSectionProps {
  readonly t: Translate
  readonly locale: Locale
  readonly client: AccountPeopleClient
  readonly account: Account
  /** The server says that this account is not (any more) theirs to see. */
  readonly onClosed: () => void
}

/** The first people of a company account and the way to all of them, which waits for nothing. */
export function AccountPeopleSection(props: AccountPeopleSectionProps): ReactElement {
  const { t, client, account, onClosed } = props
  const load = useCallback(() => client.accountPeople(account.id), [client, account.id])
  const { loaded, retry } = useLoaded(load)
  const closed = loaded.kind === 'error' && isClosed(loaded.error.code)
  useEffect(() => {
    if (closed) onClosed()
  }, [closed, onClosed])

  let body: ReactElement
  if (loaded.kind === 'ready') body = <People {...props} people={loaded.data} />
  else if (loaded.kind === 'error' && !closed) {
    body = (
      <div className="card-note">
        <LoadError t={t} error={loaded.error} onRetry={retry} />
      </div>
    )
  } else body = <Placeholder t={t} className="people-placeholder" />

  return (
    <SectionCard
      header="strip"
      className="account-part"
      headingId="account-people-heading"
      title={t('account_page_people_heading')}
      action={
        <LinkButton kind="secondary" href={accountPeoplePath(account.id)} icon={<PeopleIcon />}>
          {t('account_page_people_manage')}
        </LinkButton>
      }
    >
      {body}
    </SectionCard>
  )
}

/** Where the way to invite somebody stands on this page, if it is there at all. */
const hasInviteLink = (account: Account): boolean =>
  shownProjects(account).some(({ status, setupPending }) => status === 'active' && !setupPending)

function People({
  t,
  locale,
  account,
  people,
}: AccountPeopleSectionProps & { readonly people: AccountPeople }): ReactElement {
  const { shown, more } = firstPeople(people)
  useEffect(() => {
    markPeopleLoaded()
  }, [])
  return (
    <>
      <RowList className="people-summary">
        {shown.map((person) => (
          <Person key={person.userId} t={t} locale={locale} person={person} />
        ))}
      </RowList>
      <div className="card-note">
        {more === 0 ? null : <p>{t('account_page_people_more', { n: more })}</p>}
        <p>
          {hasInviteLink(account)
            ? t('account_page_new_person_where', { action: t('invite_form_open') })
            : t('account_page_new_person')}
        </p>
      </div>
    </>
  )
}

function Person({
  t,
  locale,
  person,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly person: AccountPerson
}): ReactElement {
  const { roles, where } = personFacts(person, t, locale)
  const nameId = `person-${person.userId}-name`
  return (
    <PersonRow
      nameId={nameId}
      name={person.displayName}
      detail={person.email}
      facts={
        <>
          {roles === '' ? null : <span className="person-roles">{roles}</span>} <span>{where}</span>
        </>
      }
    />
  )
}
