import { memo, type ReactElement } from 'react'
import type { AccountPerson } from '../api/account-people-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { followLink, projectPeoplePath } from '../routing/routing.ts'
import { StatusTag } from '../ui/parts.tsx'
import { labelText } from '../ui/show.ts'
import { activeProjects } from './account-facts.ts'
import { ACCOUNT_BLOCKED, LAST_OWNER, personButtonId } from './account-ids.ts'
import { aboutPerson, ActionButton, OwnTag, PersonRow } from './parts.tsx'
import type { AccountQuestion } from './use-account-people-actions.ts'

export interface AccountPersonRowProps {
  readonly t: Translate
  readonly locale: Locale
  readonly person: AccountPerson
  /** The person looking at the page. */
  readonly own: boolean
  /** The only owner: cannot be taken away, and the row says why. */
  readonly last?: boolean
  /** The company account is not active; ACCOUNT_BLOCKED on the page says why. */
  readonly blocked: boolean
  readonly onAsk: (question: AccountQuestion) => void
}

/** Someone in the company account, with the projects they are in and what can be done. */
export const AccountPersonRow = memo(function AccountPersonRow(
  props: AccountPersonRowProps,
): ReactElement {
  const { t, person, own, last = false, blocked, onAsk } = props
  const { userId, isOwner, active, personRemoved } = person
  const nameId = `person-${userId}-name`
  const lastOwner = last ? LAST_OWNER : null
  const button = (kind: AccountQuestion['kind']) =>
    ({
      kind: 'quiet',
      about: aboutPerson(nameId),
      onPress: () => {
        onAsk({ kind, person })
      },
    }) as const
  return (
    <PersonRow
      nameId={nameId}
      name={person.displayName}
      tags={
        <>
          {own ? <OwnTag t={t} /> : null}{' '}
          {personRemoved ? <StatusTag tone="error">{t('people_removed_tag')}</StatusTag> : null}
        </>
      }
      detail={person.email}
      facts={<Projects {...props} />}
      actions={
        personRemoved ? undefined : (
          <>
            {isOwner ? (
              <ActionButton
                {...button('removeOwner')}
                id={personButtonId(userId)}
                closedBy={lastOwner}
              >
                {t('account_owner_remove_open')}
              </ActionButton>
            ) : null}
            {!isOwner && active ? (
              <ActionButton
                {...button('addOwner')}
                id={personButtonId(userId)}
                closedBy={blocked ? ACCOUNT_BLOCKED : null}
              >
                {t('account_owner_add_open')}
              </ActionButton>
            ) : null}
            <ActionButton {...button('removePerson')} closedBy={lastOwner}>
              {t('account_person_remove_open')}
            </ActionButton>
          </>
        )
      }
      note={last ? { id: LAST_OWNER, text: t('error_last_owner') } : null}
    />
  )
})

/** The projects someone is in now; for someone who is in none any more, those they were in. */
function Projects({ t, locale, person }: AccountPersonRowProps): ReactElement | null {
  const now = activeProjects(person)
  const shown = person.active ? now : person.projects
  if (shown.length === 0) return null
  return (
    <ul className="person-projects" aria-label={t('account_people_projects_label')}>
      {shown.map(({ id, name, deleted, party, roles }) => (
        <li key={id}>
          {deleted ? (
            <>
              {name} <StatusTag tone="neutral">{t('project_deleted_tag')}</StatusTag>
            </>
          ) : (
            <a href={projectPeoplePath(id)} onClick={followLink}>
              {name}
            </a>
          )}{' '}
          <span className="person-project-roles">
            {[...roles.map(({ key, label }) => labelText(label, locale, key)), party?.name]
              .filter((part) => part !== undefined)
              .join(t('list_separator'))}
          </span>
        </li>
      ))}
    </ul>
  )
}
