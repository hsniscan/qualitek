import { memo, type ReactElement, type ReactNode } from 'react'
import type { PeopleLevel } from '../api/contract.ts'
import type { Member } from '../api/project-people-client.ts'
import type { Translate } from '../messages.ts'
import { StatusTag } from '../ui/parts.tsx'
import { memberEditor, openerId, PAGE_BLOCKED, type Editor } from './editor.ts'
import { aboutPerson, ActionButton, idList, OwnTag, PersonRow } from './parts.tsx'
import type { ProjectQuestion } from './use-project-people-actions.ts'

export interface MemberRowProps {
  readonly t: Translate
  readonly member: Member
  /** The person looking at the page. */
  readonly own: boolean
  readonly roles: string
  readonly party: string
  readonly since: string
  /** Of the person looking at the page, as the server says. */
  readonly level: PeopleLevel
  /** The project cannot be changed now; PAGE_BLOCKED on the page says why. */
  readonly blocked: boolean
  readonly onOpen: (editor: Editor) => void
  readonly onAsk: (question: ProjectQuestion) => void
  /** Just changed: the row says so. */
  readonly saved: boolean
  /** The form of this member, while it is open. */
  readonly children?: ReactNode
}

/** A member with roles, party and the day it began. Memoised: there can be hundreds of them. */
export const MemberRow = memo(function MemberRow(props: MemberRowProps): ReactElement {
  const { t, member, own, level, roles, party, since, blocked, onOpen, onAsk, saved, children } =
    props
  const { id, active, canChange } = member
  const nameId = `member-${id}-name`
  const about = aboutPerson(nameId)
  const editor = memberEditor(member)
  const noteId = `member-${id}-note`
  const editing = children !== undefined && children !== null
  const noteKey = member.personRemoved ? 'error_person_removed' : 'people_change_owner_only'
  // canChange does not speak about this one: the server refuses it with person_removed (section 1).
  const open = canChange && !(member.personRemoved && level !== 'owner')
  const closedBy = open ? null : noteId
  return (
    <PersonRow
      nameId={nameId}
      name={member.displayName}
      tags={
        <>
          {own ? <OwnTag t={t} /> : null}{' '}
          {member.isAccountOwner ? (
            <StatusTag tone="neutral">{t('account_role_owner')}</StatusTag>
          ) : null}{' '}
          {member.personRemoved ? (
            <StatusTag tone="error">{t('people_removed_tag')}</StatusTag>
          ) : null}
        </>
      }
      detail={member.email}
      facts={
        <>
          <span className="person-roles">{roles}</span> <span>{party}</span>{' '}
          {active ? <span>{t('people_member_since', { date: since })}</span> : null}
        </>
      }
      actions={
        editing ? undefined : (
          <>
            <ActionButton
              kind="quiet"
              id={openerId(editor)}
              about={about}
              closedBy={idList(closedBy, blocked ? PAGE_BLOCKED : null)}
              onPress={() => {
                onOpen(editor)
              }}
            >
              {t(active ? 'people_change_open' : 'people_reactivate_open')}
            </ActionButton>
            {active ? (
              <ActionButton
                kind="quiet"
                about={about}
                closedBy={closedBy}
                onPress={() => {
                  onAsk({ kind: 'deactivate', member })
                }}
              >
                {t('people_deactivate_open')}
              </ActionButton>
            ) : null}
          </>
        )
      }
      saved={saved ? t('people_saved') : null}
      note={open ? null : { id: noteId, text: t(noteKey) }}
    >
      {children}
    </PersonRow>
  )
})
