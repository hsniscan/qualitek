import { useState, type ReactElement } from 'react'
import type { ApiResult, FormField } from '../api/contract.ts'
import type { CreatedInvitation, Party, ProjectPeople } from '../api/project-people-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import { TextField } from '../auth/TextField.tsx'
import { useAuthForm } from '../auth/use-auth-form.ts'
import { emailError, trimAsciiSpace } from '../auth/validation.ts'
import type { Locale, Translate } from '../messages.ts'
import { FORM_TIMING, useRequestId } from '../projects/form-support.ts'
import { PlusIcon } from '../ui/icons.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { NO_CHOICE } from './choice.ts'
import { formIdOf } from './editor.ts'
import { INVITE_WORDING } from './labels.ts'
import { ActionButton } from './parts.tsx'
import { PartyForm } from './PartyForm.tsx'
import type { InvitationValues, PartyValues } from './project-people-commands.ts'
import { RoleFields } from './RoleFields.tsx'
import { hasErrors, showErrors } from './show-errors.ts'
import { useRoleChoice } from './use-role-choice.ts'

const ORDER: readonly FormField[] = ['email', 'partyId', 'roleKeys']
const FORM_ID = formIdOf('invite')
const ADD_PARTY_ID = `${FORM_ID}-add-party`
const PARTY_ID = `${FORM_ID}-partyId`
const PARTY_FORM_ID = `${FORM_ID}-party`

export interface InviteFormProps {
  readonly t: Translate
  readonly locale: Locale
  readonly people: ProjectPeople
  /** Nothing yet that keeps the package installation from being undone. */
  readonly first: boolean
  readonly focusOn: (...ids: readonly string[]) => void
  readonly onSend: (id: string, values: InvitationValues) => Promise<ApiResult<CreatedInvitation>>
  readonly onAddParty: (id: string, values: PartyValues) => Promise<ApiResult<Party>>
  readonly onCancel: () => void
}

/** "Projeye davet et": email, then party, then role (decision 0013, section 13). */
export function InviteForm(props: InviteFormProps): ReactElement {
  const { t, locale, people, first, focusOn, onSend, onAddParty, onCancel } = props
  const [email, setEmail] = useState('')
  const [adding, setAdding] = useState(false)
  const form = useAuthForm(ORDER, FORM_TIMING)
  // One id for every attempt at the same invitation; a new one once a field changes (section 2).
  const requestId = useRequestId()
  const partyRequestId = useRequestId()
  const { choice, setChoice, consent, check } = useRoleChoice(people, NO_CHOICE, false)
  const { partyId, roleKeys } = choice

  const submit = (): void => {
    const wrongEmail = emailError(email)
    const errors = check(wrongEmail === null ? [] : [wrongEmail])
    if (errors === null) return
    if (hasErrors(errors)) showErrors(form, errors)
    if (hasErrors(errors) || partyId === null) return
    void form.run(
      [],
      async () => {
        const values = { email: trimAsciiSpace(email), roleKeys, partyId }
        const result = await onSend(requestId.current(), values)
        if (!result.ok && result.error.code === 'conflict') requestId.renew()
        return result
      },
      () => undefined,
    )
  }

  const addParty = async (values: PartyValues): Promise<ApiResult<Party>> => {
    const result = await onAddParty(partyRequestId.current(), values)
    if (result.ok || result.error.code === 'conflict') partyRequestId.renew()
    return result
  }

  return (
    <SectionCard headingId="invite-heading" title={t('invite_form_heading')}>
      <form
        noValidate
        className="people-form"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <FormAlert
          t={t}
          error={form.error}
          field={form.alertField}
          alertRef={form.alertRef}
          wording={INVITE_WORDING}
        />
        <TextField
          t={t}
          formId={FORM_ID}
          inputRef={form.fieldRef}
          field="email"
          label={t('email_label')}
          value={email}
          onValue={(value) => {
            setEmail(value)
            requestId.renew()
            form.clearField('email')
          }}
          rule={form.fieldRules.email}
          message={
            form.fieldRules.email === 'required' ? t('invite_form_email_required') : undefined
          }
          invalid={form.invalid.has('email')}
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
        />
        <RoleFields
          t={t}
          locale={locale}
          formId={FORM_ID}
          people={people}
          choice={choice}
          onChoice={(next) => {
            setChoice(next)
            requestId.renew()
          }}
          partyOptional={false}
          consent={consent}
          form={form}
        >
          {adding ? (
            <PartyForm
              t={t}
              formId={PARTY_FORM_ID}
              party={null}
              first={first}
              inside
              onEdited={partyRequestId.renew}
              onSend={addParty}
              onSaved={(party) => {
                setChoice({ roleKeys: [], partyId: party.id })
                requestId.renew()
                form.clearField('partyId')
                setAdding(false)
                focusOn(PARTY_ID)
              }}
              onCancel={() => {
                setAdding(false)
                focusOn(ADD_PARTY_ID)
              }}
            />
          ) : (
            <div className="party-inside-open">
              <ActionButton
                kind="quiet"
                id={ADD_PARTY_ID}
                icon={<PlusIcon />}
                onPress={() => {
                  setAdding(true)
                }}
              >
                {t('party_add')}
              </ActionButton>
            </div>
          )}
        </RoleFields>
        <div className="form-actions">
          <button type="submit" className="button-primary button-link" aria-disabled={form.pending}>
            {t(form.pending ? 'invite_form_pending' : 'invite_form_submit')}
          </button>
          <button
            type="button"
            className="button-quiet"
            aria-disabled={form.pending}
            onClick={() => {
              if (!form.pending) onCancel()
            }}
          >
            {t('cancel')}
          </button>
        </div>
      </form>
    </SectionCard>
  )
}
