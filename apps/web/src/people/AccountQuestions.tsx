import type { ReactElement } from 'react'
import type { AccountPerson } from '../api/account-people-client.ts'
import type { MessageKey, Translate } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import {
  activeProjects,
  isFromOutside,
  openProjects,
  partyNamesOf,
  projectNamesOf,
  projectsWithoutManager,
} from './account-facts.ts'
import { PersonLine } from './parts.tsx'
import type { AccountPeopleActions, AccountQuestion } from './use-account-people-actions.ts'

interface Wording {
  readonly title: MessageKey
  readonly confirm: MessageKey
  readonly pending: MessageKey
}

const WORDING: Readonly<Record<AccountQuestion['kind'], Wording>> = {
  addOwner: {
    title: 'account_owner_add_confirm_title',
    confirm: 'account_owner_add_open',
    pending: 'account_owner_add_pending',
  },
  removeOwner: {
    title: 'account_owner_remove_confirm_title',
    confirm: 'account_owner_remove_open',
    pending: 'account_owner_remove_pending',
  },
  removePerson: {
    title: 'account_person_remove_confirm_title',
    confirm: 'account_person_remove_open',
    pending: 'account_person_remove_pending',
  },
}

export interface AccountQuestionsProps {
  readonly t: Translate
  /** The person signed in. */
  readonly self: string
  readonly actions: AccountPeopleActions
}

/** What is asked before an owner is added or taken away, with what it leads to (section 13). */
export function AccountQuestions({ t, self, actions }: AccountQuestionsProps): ReactElement | null {
  const { question, ask, answer, action } = actions
  if (question === null) return null
  const { kind, person } = question
  const words = WORDING[kind]
  const own = person.userId === self
  return (
    <ConfirmDialog
      title={t(words.title, { name: person.displayName })}
      confirmLabel={t(action.pending ? words.pending : words.confirm)}
      cancelLabel={t('cancel')}
      pending={action.pending}
      onConfirm={() => {
        answer(question)
      }}
      onCancel={() => {
        ask(null)
      }}
    >
      {/* The other question names the email in its own sentence. */}
      {kind === 'addOwner' ? null : <PersonLine person={person} />}
      {kind === 'addOwner' ? <AddOwnerText t={t} person={person} /> : null}
      {kind === 'removeOwner' ? <RemoveOwnerText t={t} person={person} own={own} /> : null}
      {kind === 'removePerson' ? <RemovePersonText t={t} person={person} own={own} /> : null}
    </ConfirmDialog>
  )
}

/** Names at the end of a sentence: one that ends in "Ltd. Şti." brings the full stop with it. */
const inSentence = (t: Translate, names: readonly string[]): string =>
  names.join(t('list_separator')).replace(/\.$/, '')

interface TextProps {
  readonly t: Translate
  readonly person: AccountPerson
}

function AddOwnerText({ t, person }: TextProps): ReactElement {
  const parties = partyNamesOf(person)
  return (
    <>
      <p>
        {t('account_owner_add_confirm_person', {
          email: person.email,
          parties: parties.length === 0 ? t('people_no_party') : inSentence(t, parties),
        })}
      </p>
      <p>{t('account_owner_add_confirm_text')}</p>
      {isFromOutside(person) ? (
        <p className="warning">{t('account_owner_add_confirm_outside')}</p>
      ) : null}
    </>
  )
}

function RemoveOwnerText({ t, person, own }: TextProps & { readonly own: boolean }): ReactElement {
  const projects = projectNamesOf(openProjects(person))
  return (
    <>
      {own ? <p className="warning">{t('account_owner_remove_confirm_self')}</p> : null}
      <p>{t('account_owner_remove_confirm_text')}</p>
      {projects.length === 0 ? null : (
        <>
          <p>
            {t('account_owner_remove_confirm_projects', {
              projects: inSentence(t, projects),
            })}
          </p>
          <p>{t('account_owner_remove_confirm_manager')}</p>
        </>
      )}
    </>
  )
}

function RemovePersonText({ t, person, own }: TextProps & { readonly own: boolean }): ReactElement {
  const projects = activeProjects(person).length
  const invitations = person.openInvitations
  const unmanaged = projectNamesOf(projectsWithoutManager(person))
  return (
    <>
      {own ? <p className="warning">{t('account_person_remove_confirm_self')}</p> : null}
      {projects + invitations === 0 ? null : (
        <p>
          {projects === 0 ? null : t(counted(projects, PROJECTS), { n: projects })}{' '}
          {invitations === 0 ? null : t(counted(invitations, INVITATIONS), { n: invitations })}
        </p>
      )}
      <p>{t('account_person_remove_confirm_history')}</p>
      {unmanaged.length === 0 ? null : (
        <p className="warning">
          {t('account_person_remove_confirm_last_manager', {
            projects: inSentence(t, unmanaged),
          })}
        </p>
      )}
    </>
  )
}

interface CountKeys {
  readonly one: MessageKey
  readonly other: MessageKey
}
const PROJECTS: CountKeys = {
  one: 'account_person_remove_confirm_projects_one',
  other: 'account_person_remove_confirm_projects_other',
}
const INVITATIONS: CountKeys = {
  one: 'account_person_remove_confirm_invitations_one',
  other: 'account_person_remove_confirm_invitations_other',
}
const counted = (n: number, keys: CountKeys): MessageKey => (n === 1 ? keys.one : keys.other)
