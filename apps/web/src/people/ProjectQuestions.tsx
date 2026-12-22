import type { ReactElement } from 'react'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { leavesNoManager } from './choice.ts'
import { PersonLine } from './parts.tsx'
import type { ProjectSectionProps } from './project-section.ts'

/** What is asked before a member or an invitation is taken away, with what it leads to. */
export function ProjectQuestions({ t, data, actions }: ProjectSectionProps): ReactElement | null {
  const { question, ask, answer, action } = actions
  if (question === null) return null
  const shared = {
    cancelLabel: t('cancel'),
    pending: action.pending,
    onConfirm: () => {
      answer(question)
    },
    onCancel: () => {
      ask(null)
    },
  } as const

  if (question.kind === 'revoke') {
    return (
      <ConfirmDialog
        {...shared}
        title={t('people_invitation_revoke_confirm_title')}
        confirmLabel={t(
          action.pending ? 'people_invitation_revoke_pending' : 'people_invitation_revoke',
        )}
      >
        <p>
          {t('people_invitation_revoke_confirm_text', { email: question.invitation.email ?? '' })}
        </p>
      </ConfirmDialog>
    )
  }

  const { member } = question
  return (
    <ConfirmDialog
      {...shared}
      title={t('people_deactivate_confirm_title', { name: member.displayName })}
      confirmLabel={t(action.pending ? 'people_deactivate_pending' : 'people_deactivate_open')}
    >
      <PersonLine person={member} />
      <p>{t('people_deactivate_confirm_text')}</p>
      {member.isAccountOwner ? <p>{t('people_deactivate_confirm_owner')}</p> : null}
      {leavesNoManager(data.people, member) ? (
        <p className="warning">{t('people_last_manager_warning')}</p>
      ) : null}
    </ConfirmDialog>
  )
}
