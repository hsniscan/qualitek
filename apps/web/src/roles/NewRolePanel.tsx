import { useMemo, useRef, useState, type ReactElement, type RefObject } from 'react'
import { ROLE_PARTY_KINDS } from '../api/contract.ts'
import type { Translate } from '../messages.ts'
import { closingOf } from './closing.ts'
import { sameRights, type NewRole } from './draft.ts'
import { giveableOf } from './giveable.ts'
import { rightsOf, type PartyKindOfRole } from './grants.ts'
import { ROLE_PARTY_KEY } from './labels.ts'
import { NameFields, nameProblem } from './NameFields.tsx'
import { RightsEditor } from './RightsEditor.tsx'
import { BackToList } from './RolePanel.tsx'
import type { RolesViewProps } from './RolesView.tsx'
import { SaveBar } from './SaveBar.tsx'
import { ROLE_HEADING } from './use-roles-page.ts'

/** A role that is not there yet: named, given its boxes and saved in one go. */
export function NewRolePanel(props: RolesViewProps & { readonly draft: NewRole }): ReactElement {
  const { t, user, data, names, page, draft } = props
  const { roles } = data
  const { locale } = user
  const { start, from, partyKind } = draft
  const [tried, setTried] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const partyRef = useRef<HTMLSelectElement>(null)
  const closing = useMemo(() => closingOf(null, start, giveableOf(roles), null), [start, roles])
  const source = roles.roles.find(({ id }) => id === from)
  const isNarrower = source !== undefined && !sameRights(rightsOf(source), start)
  const problem = nameProblem(draft, roles, locale)
  const save = (): void => {
    setTried(true)
    if (problem !== null) inputRef.current?.focus()
    else if (partyKind === null) partyRef.current?.focus()
    else page.saveNew(draft)
  }
  return (
    <section className="card card-plain role-panel" aria-labelledby={ROLE_HEADING}>
      <BackToList t={t} onBack={page.backToList} />
      <h2 id={ROLE_HEADING} tabIndex={-1}>
        {from === null ? t('roles_new') : t('roles_copy_heading', { role: names.role(from) })}
      </h2>
      {from === null ? null : <p>{t('roles_copy_hint')}</p>}
      {isNarrower ? <p className="role-note">{t('roles_copy_narrower_hint')}</p> : null}
      <form
        noValidate
        className="people-form"
        aria-labelledby={ROLE_HEADING}
        onSubmit={(event) => {
          event.preventDefault()
          if (!page.changes.action.pending) save()
        }}
      >
        <NameFields
          t={t}
          locale={locale}
          roles={roles}
          text={draft}
          problem={tried ? problem : null}
          inputRef={inputRef}
          onText={({ label, description }) => {
            page.draftNew({ ...draft, label, description })
          }}
        />
        {from === null ? (
          <PartyField
            t={t}
            value={partyKind}
            missing={tried && partyKind === null}
            selectRef={partyRef}
            onValue={(chosen) => {
              page.draftNew({ ...draft, partyKind: chosen })
            }}
          />
        ) : null}
      </form>
      <RightsEditor
        t={t}
        locale={locale}
        roles={roles}
        names={names}
        rights={draft.rights}
        closing={closing}
        onRights={(rights) => {
          page.draftNew({ ...draft, rights })
        }}
      />
      <SaveBar
        t={t}
        pending={page.changes.action.pending}
        discard="roles_discard_new"
        onSave={save}
        onDiscard={page.dropNew}
      />
    </section>
  )
}

interface PartyFieldProps {
  readonly t: Translate
  readonly value: PartyKindOfRole | null
  readonly missing: boolean
  readonly selectRef: RefObject<HTMLSelectElement | null>
  readonly onValue: (value: PartyKindOfRole | null) => void
}

/** A copy is for whom the role it comes from is for; here it is chosen, once and for all. */
function PartyField({ t, value, missing, selectRef, onValue }: PartyFieldProps): ReactElement {
  return (
    <div className="field">
      <label htmlFor="role-party">{t('roles_party_label')}</label>
      <div className="input-row">
        <select
          ref={selectRef}
          id="role-party"
          value={value ?? ''}
          aria-invalid={missing}
          aria-describedby={missing ? 'role-party-error' : 'role-party-hint'}
          onChange={(event) => {
            onValue(ROLE_PARTY_KINDS.find((kind) => kind === event.target.value) ?? null)
          }}
        >
          <option value="">{t('roles_party_choose')}</option>
          {ROLE_PARTY_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(ROLE_PARTY_KEY[kind])}
            </option>
          ))}
        </select>
      </div>
      {missing ? (
        <p id="role-party-error" className="field-error">
          {t('roles_new_party_required')}
        </p>
      ) : null}
      <p id="role-party-hint" className="field-hint">
        {t('roles_party_hint')}
      </p>
    </div>
  )
}
