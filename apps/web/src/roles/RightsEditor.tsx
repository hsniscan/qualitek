import type { ReactElement } from 'react'
import type { ProjectRoles } from '../api/roles-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { idList } from '../people/parts.tsx'
import { RightBox } from './boxes.tsx'
import { shareOf, type Closing } from './closing.ts'
import type { Power } from './giveable.ts'
import type { Rights } from './grants.ts'
import { SCOPE_HINT_KEY, SCOPE_KEY, SCOPES } from './labels.ts'
import { ModulesSection } from './ModulesSection.tsx'
import type { RoleNames } from './names.ts'
import { ONLY_ADMIN } from './use-roles-page.ts'

export interface RightsEditorProps {
  readonly t: Translate
  readonly locale: Locale
  readonly roles: ProjectRoles
  readonly names: RoleNames
  readonly rights: Rights
  readonly closing: Closing
  readonly onRights: (rights: Rights) => void
}

/** Everything a role gives, as boxes: which records, the project itself, then table by table. */
export function RightsEditor(props: RightsEditorProps): ReactElement {
  return (
    <>
      <ScopeField {...props} />
      <PowersField {...props} />
      <ModulesSection {...props} />
    </>
  )
}

const hintId = (scope: string): string => `scope-${scope}`

function ScopeField({ t, rights, closing, onRights }: RightsEditorProps): ReactElement {
  const { grants } = rights
  const closedBy = closing.all ?? (closing.onlyAdmin ? ONLY_ADMIN : null)
  return (
    <fieldset className="role-part choice">
      <legend>{t('roles_scope_heading')}</legend>
      {SCOPES.map((scope) => (
        <label
          key={scope}
          className={closedBy === null ? 'right-radio' : 'right-radio right-box-closed'}
        >
          <input
            type="radio"
            name="party_scope"
            checked={grants.party_scope === scope}
            aria-disabled={closedBy !== null}
            aria-describedby={idList(closedBy, hintId(scope))}
            onChange={() => {
              if (closedBy === null) {
                onRights({ ...rights, grants: { ...grants, party_scope: scope } })
              }
            }}
          />
          <span>
            {t(SCOPE_KEY[scope])}{' '}
            <span id={hintId(scope)} className="role-hint">
              {t(SCOPE_HINT_KEY[scope])}
            </span>
          </span>
        </label>
      ))}
      {grants.party_scope === 'assigned' ? (
        <p className="role-note">{t('roles_assigned_note')}</p>
      ) : null}
    </fieldset>
  )
}

const POWER_KEY: Readonly<Record<Power, MessageKey>> = {
  definition_view: 'roles_power_definition_view',
  definition_edit: 'roles_power_definition_edit',
  manage_users: 'roles_power_manage_users',
  ai_spend: 'roles_power_ai_spend',
}
const POWER_ORDER = ['definition_view', 'definition_edit', 'manage_users', 'ai_spend'] as const

const hasPower = ({ grants }: Rights, power: Power): boolean => {
  switch (power) {
    case 'definition_view':
      return grants.definition !== 'none'
    case 'definition_edit':
      return grants.definition === 'edit'
    case 'manage_users':
      return grants.manage_users === true
    case 'ai_spend':
      return grants.ai_spend
  }
}

/** Whoever changes the roles sees them: the two boxes are one value of the role. */
const withPower = (rights: Rights, power: Power, on: boolean): Rights => {
  const { grants } = rights
  switch (power) {
    case 'definition_view':
      return { ...rights, grants: { ...grants, definition: on ? 'view' : 'none' } }
    case 'definition_edit':
      return { ...rights, grants: { ...grants, definition: on ? 'edit' : 'view' } }
    case 'manage_users':
    case 'ai_spend':
      return { ...rights, grants: { ...grants, [power]: on } }
  }
}

function PowersField({ t, rights, closing, onRights }: RightsEditorProps): ReactElement {
  const limited = closing.all === null && POWER_ORDER.some(closing.power)
  const closedBy = (power: Power): string | null => {
    if (closing.all !== null) return closing.all
    if (closing.onlyAdmin && power !== 'ai_spend') return ONLY_ADMIN
    return closing.power(power) ? 'powers-owner' : null
  }
  return (
    <fieldset className="role-part choice">
      <legend>{t('roles_powers_heading')}</legend>
      <div className="right-boxes">
        {POWER_ORDER.map((power) => (
          <RightBox
            key={power}
            label={t(POWER_KEY[power])}
            share={shareOf(hasPower(rights, power) ? 1 : 0, 1)}
            closedBy={closedBy(power)}
            onChange={(on) => {
              onRights(withPower(rights, power, on))
            }}
          />
        ))}
      </div>
      {limited ? (
        <p id="powers-owner" className="role-hint">
          {t('roles_powers_owner_only')}
        </p>
      ) : null}
      <p className="role-hint">{t('roles_powers_hint')}</p>
    </fieldset>
  )
}
