import { useState, type KeyboardEvent, type ReactElement } from 'react'
import {
  PARTY_KINDS,
  type ApiResult,
  type FieldError,
  type FormField,
  type PartyKind,
} from '../api/contract.ts'
import type { Party } from '../api/project-people-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import { TextField } from '../auth/TextField.tsx'
import { useAuthForm } from '../auth/use-auth-form.ts'
import { errorKey, type Translate } from '../messages.ts'
import { FORM_TIMING } from '../projects/form-support.ts'
import { nameError } from '../projects/validation.ts'
import { PARTY_KIND_KEY, PARTY_WORDING } from './labels.ts'
import type { PartyValues } from './project-people-commands.ts'
import { SelectField } from './SelectField.tsx'
import { hasErrors, showErrors } from './show-errors.ts'

const ORDER: readonly FormField[] = ['name', 'kind']

export interface PartyFormProps {
  readonly t: Translate
  readonly formId: string
  /** The party to change; null adds one. */
  readonly party: Party | null
  /** The first party closes the way back for the package installation: said before the button. */
  readonly first: boolean
  /**
   * It stands inside the invitation form. Forms cannot be inside each other, so this one is then a
   * group with its own Enter key: that must not send the invitation around it.
   */
  readonly inside?: boolean
  /** Something was changed: the next attempt is about something else. */
  readonly onEdited?: () => void
  readonly onSend: (values: PartyValues) => Promise<ApiResult<Party>>
  readonly onSaved?: (party: Party) => void
  readonly onCancel: () => void
}

const kindOf = (value: string): PartyKind | null =>
  PARTY_KINDS.find((kind) => kind === value) ?? null

const submitKey = (
  adding: boolean,
  pending: boolean,
): 'party_add' | 'party_add_pending' | 'people_save' | 'people_save_pending' => {
  if (adding) return pending ? 'party_add_pending' : 'party_add'
  return pending ? 'people_save_pending' : 'people_save'
}

function check(name: string, kind: PartyKind | null): readonly FieldError[] {
  const wrongName = nameError(name)
  return [
    ...(wrongName === null ? [] : [wrongName]),
    ...(kind === null ? [{ field: 'kind', rule: 'required' } as const] : []),
  ]
}

/** Name and kind of a party, in the list of parties and inside the invitation form. */
export function PartyForm(props: PartyFormProps): ReactElement {
  const { t, formId, party, first, inside = false, onEdited, onSend, onSaved, onCancel } = props
  const [name, setName] = useState(party?.name ?? '')
  const [kind, setKind] = useState<PartyKind | null>(party?.kind ?? null)
  const form = useAuthForm(ORDER, FORM_TIMING)
  const warningId = `${formId}-first`
  const nameCode = form.fieldCodes.name
  const submitClass = `button-${inside ? 'secondary' : 'primary'} button-link`

  const submit = (): void => {
    const errors = check(name, kind)
    if (hasErrors(errors)) showErrors(form, errors)
    if (hasErrors(errors) || kind === null) return
    void form.run(
      [],
      () => onSend({ name, kind }),
      (saved) => {
        onSaved?.(saved)
      },
    )
  }

  const fields = (
    <>
      <FormAlert
        t={t}
        error={form.error}
        field={form.alertField}
        alertRef={form.alertRef}
        wording={PARTY_WORDING}
      />
      <TextField
        t={t}
        formId={formId}
        inputRef={form.fieldRef}
        field="name"
        label={t('party_name_label')}
        value={name}
        onValue={(value) => {
          setName(value)
          onEdited?.()
          form.clearField('name')
        }}
        rule={form.fieldRules.name}
        message={nameCode === undefined ? undefined : t(errorKey(nameCode))}
        invalid={form.invalid.has('name')}
        autoComplete="off"
        autoFocus
      />
      <SelectField
        t={t}
        formId={formId}
        inputRef={form.fieldRef}
        field="kind"
        label={t('party_kind_label')}
        value={kind ?? ''}
        empty={t('field_kind_required')}
        options={PARTY_KINDS.map((value) => ({ value, text: t(PARTY_KIND_KEY[value]) }))}
        onValue={(value) => {
          setKind(kindOf(value))
          onEdited?.()
          form.clearField('kind')
        }}
        rule={form.fieldRules.kind}
        invalid={form.invalid.has('kind')}
      />
      {first ? (
        <p id={warningId} className="warning">
          {t('party_first_warning')}
        </p>
      ) : null}
      <div className="form-actions">
        <button
          type={inside ? 'button' : 'submit'}
          className={submitClass}
          aria-disabled={form.pending}
          aria-describedby={first ? warningId : undefined}
          onClick={inside ? submit : undefined}
        >
          {t(submitKey(party === null, form.pending))}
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
    </>
  )

  if (inside) {
    return (
      <div
        role="group"
        aria-label={t('party_add')}
        className="party-inside"
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return
          event.preventDefault()
          submit()
        }}
      >
        {fields}
      </div>
    )
  }
  return (
    <form
      noValidate
      className="people-form"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      {fields}
    </form>
  )
}
