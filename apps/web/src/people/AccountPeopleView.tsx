import { useEffect, useRef, type ReactElement } from 'react'
import type { AccountEvent, AccountPeople, AccountPerson } from '../api/account-people-client.ts'
import type { AuthUser } from '../api/auth-client.ts'
import type { Account } from '../api/projects-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { markPeopleLoaded } from '../perf.ts'
import { browserTimeZone } from '../projects/TimeZoneField.tsx'
import { Collapsed } from '../ui/Collapsed.tsx'
import { ItemRow, RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { formatDay } from '../ui/show.ts'
import { groupsOf } from './account-facts.ts'
import { ACCOUNT_BLOCKED, MEMBERS_HEADING, OWNERS_HEADING } from './account-ids.ts'
import { AccountPersonRow } from './AccountPersonRow.tsx'
import { AccountQuestions } from './AccountQuestions.tsx'
import { ACCOUNT_EVENT_KEY } from './labels.ts'
import { OwnerTransfer } from './OwnerTransfer.tsx'
import { Count } from './parts.tsx'
import type { AccountPeopleActions } from './use-account-people-actions.ts'

export interface AccountPeopleViewProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly people: AccountPeople
  /** Null while the list of accounts is being read, or when it could not be. */
  readonly account: Account | null
  readonly actions: AccountPeopleActions
}

/** Under the heading, once everything has been read. */
export function AccountPeopleView(props: AccountPeopleViewProps): ReactElement {
  const { t, user, people, account, actions } = props
  const { action } = actions
  const groups = groupsOf(people)
  const { owners, members, inactive } = groups
  const ownersRef = useRef<HTMLHeadingElement>(null)
  const membersRef = useRef<HTMLHeadingElement>(null)
  const blocked = account !== null && account.status !== 'active'
  const own = owners.find(({ userId }) => userId === user.id)
  useEffect(() => {
    markPeopleLoaded()
  }, [])

  const rows = (list: readonly AccountPerson[], last = false): ReactElement => (
    <RowList>
      {list.map((person) => (
        <AccountPersonRow
          key={person.userId}
          t={t}
          locale={user.locale}
          person={person}
          own={person.userId === user.id}
          last={last}
          blocked={blocked}
          onAsk={actions.ask}
        />
      ))}
    </RowList>
  )

  return (
    <>
      {blocked ? (
        <p id={ACCOUNT_BLOCKED} className="people-blocked">
          {t('account_people_blocked')}
        </p>
      ) : null}
      <FormAlert t={t} error={action.error} alertRef={action.alertRef} />
      <SectionCard
        header="strip"
        headingId={OWNERS_HEADING}
        headingRef={ownersRef}
        title={t('account_people_owners_heading')}
        aside={<Count of={owners} />}
      >
        {rows(owners, owners.length === 1)}
      </SectionCard>
      <SectionCard
        header="strip"
        headingId={MEMBERS_HEADING}
        headingRef={membersRef}
        title={t('account_people_members_heading')}
        aside={<Count of={members} />}
      >
        {members.length === 0 ? (
          <p className="card-note">{t('account_people_members_empty')}</p>
        ) : (
          rows(members)
        )}
        {inactive.length === 0 ? null : (
          <Collapsed title={t('account_people_inactive_heading', { n: inactive.length })}>
            {rows(inactive)}
          </Collapsed>
        )}
      </SectionCard>
      {own === undefined ? null : (
        <OwnerTransfer t={t} groups={groups} own={own} blocked={blocked} actions={actions} />
      )}
      <Events t={t} user={user} events={people.events} />
      <AccountQuestions t={t} self={user.id} actions={actions} />
    </>
  )
}

/** Who did what to whom: every owner sees it (decision 0013, section 8). */
function Events({
  t,
  user,
  events,
}: {
  readonly t: Translate
  readonly user: AuthUser
  readonly events: readonly AccountEvent[]
}): ReactElement {
  // An account has no zone of its own, so the day is the reader's.
  const zone = browserTimeZone()
  return (
    <SectionCard
      header="strip"
      headingId="account-events-heading"
      title={t('account_events_heading')}
    >
      {events.length === 0 ? (
        <p className="card-note">{t('account_events_empty')}</p>
      ) : (
        <RowList className="event-list">
          {events.map(({ id, action, actorName, personName, createdAt }) => (
            <ItemRow
              key={id}
              name={t(ACCOUNT_EVENT_KEY[action], { actor: actorName, person: personName })}
              aside={
                <time className="item-row-detail" dateTime={createdAt}>
                  {formatDay(createdAt, user.locale, zone)}
                </time>
              }
            />
          ))}
        </RowList>
      )}
    </SectionCard>
  )
}
