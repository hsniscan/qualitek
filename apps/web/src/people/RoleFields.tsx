import type { ReactElement, ReactNode } from 'react'
import type { ProjectPeople, ProjectRole, RoleChoice } from '../api/project-people-client.ts'
import type { AuthForm } from '../auth/use-auth-form.ts'
import { fieldErrorKey, type Locale, type MessageKey, type Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { blockedBy, partyOf, possible, suits, toggled, type Blocked } from './choice.ts'
import { PARTY_KIND_KEY } from './labels.ts'
import { idList } from './parts.tsx'
import { SelectField } from './SelectField.tsx'
import type { SeeAllConsent } from './use-role-choice.ts'

export interface RoleFieldsProps {
  readonly t: Translate
  readonly locale: Locale
  readonly formId: string
  readonly people: ProjectPeople
  readonly choice: RoleChoice
  readonly onChoice: (choice: RoleChoice) => void
  /** Only an account owner can be in a project without a party. */
  readonly partyOptional: boolean
  readonly consent: SeeAllConsent
  readonly form: AuthForm
  readonly autoFocus?: boolean
  /** Names of the roles that wait for a party that fits (useRoleChoice). */
  readonly held?: string
  /** Between the party and the roles: adding a party that is not in the list. */
  readonly children?: ReactNode
}

/** First the party, then the roles that go with it (decision 0013, section 13). */
export function RoleFields(props: RoleFieldsProps): ReactElement {
  const { t, people, choice, onChoice, partyOptional, form, held = '' } = props
  const heldId = held === '' ? null : `${props.formId}-held`
  return (
    <>
      {heldId === null ? null : <p id={heldId}>{t('role_held_by_party', { roles: held })}</p>}
      <SelectField
        t={t}
        formId={props.formId}
        field="partyId"
        label={t('party_label')}
        value={choice.partyId ?? ''}
        empty={t(partyOptional ? 'people_no_party' : 'invite_form_party_placeholder')}
        options={people.parties.map(({ id, name, kind }) => ({
          value: id,
          text: `${name} (${t(PARTY_KIND_KEY[kind])})`,
        }))}
        onValue={(value) => {
          onChoice(possible(people, { ...choice, partyId: value === '' ? null : value }))
          form.clearField('partyId')
          form.clearField('roleKeys')
        }}
        rule={form.fieldRules.partyId}
        invalid={form.invalid.has('partyId')}
        inputRef={form.fieldRef}
        autoFocus={props.autoFocus ?? false}
        describedBy={heldId}
      />
      {props.children}
      <RoleOptions {...props} />
      <SeeAllQuestion {...props} />
    </>
  )
}

function RoleOptions(props: RoleFieldsProps): ReactElement {
  const { t, formId, people, choice, partyOptional, form } = props
  const party = partyOf(people.parties, choice.partyId)
  const rule = form.fieldRules.roleKeys
  const errorId = `${formId}-roleKeys-error`
  const waiting = party === null && !partyOptional
  // With children the form itself can add a party; otherwise it is done elsewhere on the page.
  const addFirst = people.parties.length === 0 && props.children === undefined
  const fitting = people.roles.filter((role) => suits(role, party))
  const others = people.roles.filter((role) => !suits(role, party))
  // The first box takes the focus when no role was chosen.
  const first = fitting[0] ?? others[0]
  const list = (roles: readonly ProjectRole[]): ReactElement => (
    <ul className="package-options">
      {roles.map((role) => (
        <RoleOption
          key={role.key}
          {...props}
          role={role}
          blocked={blockedBy(role, party)}
          first={role === first}
          errorId={rule === undefined ? null : errorId}
        />
      ))}
    </ul>
  )
  return (
    <fieldset className="field choice">
      <legend>{t('role_label')}</legend>
      {waiting ? (
        <p className="field-hint">{t(addFirst ? 'role_no_party_yet' : 'role_needs_party_first')}</p>
      ) : null}
      {waiting || fitting.length === 0 ? null : list(fitting)}
      {waiting || others.length === 0 ? null : (
        <details className="other-roles" open={fitting.length === 0}>
          <summary>{t('role_other_kinds', { n: others.length })}</summary>
          {list(others)}
        </details>
      )}
      {rule === undefined ? null : (
        <p id={errorId} className="field-error">
          {t(fieldErrorKey('roleKeys', rule))}
        </p>
      )}
    </fieldset>
  )
}

const BLOCKED_KEY: Readonly<Record<Blocked, MessageKey>> = {
  restricted: 'role_blocked_restricted',
  party_kind: 'role_blocked_party_kind',
  needs_party: 'field_party_id_party_required',
}

const blockedKey = (blocked: Blocked, { parties }: ProjectPeople): MessageKey =>
  blocked === 'needs_party' && parties.length === 0 ? 'role_no_party_yet' : BLOCKED_KEY[blocked]

interface RoleOptionProps extends RoleFieldsProps {
  readonly role: ProjectRole
  readonly blocked: Blocked | null
  readonly first: boolean
  readonly errorId: string | null
}

/** A role that cannot be given stays in the list, closed, with the reason under it. */
function RoleOption(props: RoleOptionProps): ReactElement {
  const { t, locale, formId, choice, onChoice, form, role, blocked, first, errorId } = props
  const inputId = `${formId}-role-${role.key}`
  const infoId = `${inputId}-info`
  // Beside a role that does not go with this party at all, it would only be noise.
  const seesAll = role.seesAll && blocked !== 'party_kind'
  const informed = seesAll || blocked !== null
  return (
    <li className="package-option">
      <label className="choice-option">
        <input
          ref={first ? form.fieldRef('roleKeys') : undefined}
          id={inputId}
          type="checkbox"
          data-field={first ? 'roleKeys' : undefined}
          data-role={role.key}
          checked={choice.roleKeys.includes(role.key)}
          // Not `disabled`: it stays reachable with the keyboard, so the reason can be read.
          aria-disabled={blocked !== null}
          onChange={() => {
            if (blocked !== null) return
            onChoice(toggled(choice, role.key))
            form.clearField('roleKeys')
          }}
          aria-invalid={form.invalid.has('roleKeys')}
          aria-describedby={idList(informed ? infoId : null, errorId)}
        />
        {labelText(role.label, locale, role.key)}
      </label>
      {informed ? (
        <div id={infoId} className="package-info">
          {seesAll ? <p>{t('role_sees_all')}</p> : null}{' '}
          {blocked === null ? null : <p>{t(blockedKey(blocked, props.people))}</p>}
        </div>
      ) : null}
    </li>
  )
}

/** Not a refusal, a warning: whoever gives the role says that they mean it (section 3). */
function SeeAllQuestion({ t, formId, consent }: RoleFieldsProps): ReactElement | null {
  const { asked, given, missing, setGiven, boxRef } = consent
  if (!asked) return null
  const id = `${formId}-sees-all`
  const errorId = `${id}-error`
  return (
    <div className="field see-all">
      <label className="choice-option">
        <input
          ref={boxRef}
          id={id}
          type="checkbox"
          checked={given}
          onChange={(event) => {
            setGiven(event.target.checked)
          }}
          aria-invalid={missing}
          aria-describedby={missing ? errorId : undefined}
        />
        {t('role_sees_all_confirm')}
      </label>
      {missing ? (
        <p id={errorId} className="field-error">
          {t('role_sees_all_confirm_required')}
        </p>
      ) : null}
    </div>
  )
}
