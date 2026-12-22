import { useState, type ReactElement } from 'react'
import type { ApiResult, FormField } from '../api/contract.ts'
import type { ProjectPeople, RoleChoice } from '../api/project-people-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import { useAuthForm } from '../auth/use-auth-form.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { FORM_TIMING } from '../projects/form-support.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { PROJECT_PEOPLE_WORDING } from './labels.ts'
import { projectNames } from './names.ts'
import { PersonLine, type PersonLineProps } from './parts.tsx'
import { RoleFields } from './RoleFields.tsx'
import { hasErrors, showErrors } from './show-errors.ts'
import { useRoleChoice } from './use-role-choice.ts'

const ORDER: readonly FormField[] = ['partyId', 'roleKeys']

export interface RoleFormProps {
  readonly t: Translate
  readonly locale: Locale
  readonly formId: string
  readonly people: ProjectPeople
  /** What is chosen when the form opens; what is no longer possible is left out. */
  readonly initial: RoleChoice
  readonly partyOptional: boolean
  readonly hint?: MessageKey
  readonly submit: MessageKey
  readonly submitting: MessageKey
  /** Whose role it is; named where a question comes first. */
  readonly person?: PersonLineProps['person']
  /** Whether nobody would be left who may change the roles: asked about before sending. */
  readonly leavesNoManager?: (choice: RoleChoice) => boolean
  readonly onSend: (choice: RoleChoice) => Promise<ApiResult<unknown>>
  readonly onCancel: () => void
}

/** Role and party of one person: changing them, coming back to the project, the owner's own. */
export function RoleForm(props: RoleFormProps): ReactElement {
  const { t, locale, formId, people, partyOptional, hint, leavesNoManager, onSend } = props
  const form = useAuthForm(ORDER, FORM_TIMING)
  const { choice, setChoice, held, consent, check } = useRoleChoice(
    people,
    props.initial,
    partyOptional,
  )
  const [asking, setAsking] = useState(false)
  const submitKey = form.pending ? props.submitting : props.submit

  const send = (): void => {
    void form.run(
      [],
      async () => {
        const result = await onSend(choice)
        // Before the answer is shown: an open dialog would keep focus away from the message.
        setAsking(false)
        return result
      },
      () => undefined,
    )
  }

  const onSubmit = (): void => {
    if (form.pending) return
    const errors = check([])
    if (errors === null) return
    if (hasErrors(errors)) showErrors(form, errors)
    else if (leavesNoManager?.(choice) === true) setAsking(true)
    else send()
  }

  return (
    <form
      noValidate
      className="people-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      {hint === undefined ? null : <p>{t(hint)}</p>}
      <FormAlert
        t={t}
        error={form.error}
        field={form.alertField}
        alertRef={form.alertRef}
        wording={PROJECT_PEOPLE_WORDING}
      />
      <RoleFields
        t={t}
        locale={locale}
        formId={formId}
        people={people}
        choice={choice}
        onChoice={setChoice}
        partyOptional={partyOptional}
        consent={consent}
        held={projectNames(people, t, locale).roles(held)}
        form={form}
        autoFocus
      />
      <div className="form-actions">
        <button type="submit" className="button-primary button-link" aria-disabled={form.pending}>
          {t(submitKey)}
        </button>
        <button
          type="button"
          className="button-quiet"
          aria-disabled={form.pending}
          onClick={() => {
            if (!form.pending) props.onCancel()
          }}
        >
          {t('cancel')}
        </button>
      </div>
      {asking ? (
        <ConfirmDialog
          title={t('people_change_open')}
          confirmLabel={t(submitKey)}
          cancelLabel={t('cancel')}
          pending={form.pending}
          onConfirm={send}
          onCancel={() => {
            setAsking(false)
          }}
        >
          {props.person === undefined ? null : <PersonLine person={props.person} />}
          <p className="warning">{t('people_last_manager_warning')}</p>
        </ConfirmDialog>
      ) : null}
    </form>
  )
}
