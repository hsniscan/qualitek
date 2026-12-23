import { useMemo, type ReactElement } from 'react'
import type { RoleDetails } from '../api/roles-client.ts'
import type { Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { ChevronLeftIcon } from '../ui/icons.tsx'
import { InfoList } from '../ui/InfoList.tsx'
import { labelText } from '../ui/show.ts'
import { Busy, Lines } from './boxes.tsx'
import { closingOf } from './closing.ts'
import { dutyLines, fieldLines } from './effect-text.ts'
import { giveableOf } from './giveable.ts'
import { rightsOf } from './grants.ts'
import { ROLE_PARTY_KEY } from './labels.ts'
import { RenameForm } from './RenameForm.tsx'
import { RightsEditor } from './RightsEditor.tsx'
import type { RolesViewProps } from './RolesView.tsx'
import { SaveBar } from './SaveBar.tsx'
import { ONLY_ADMIN, PAGE_CLOSED, RENAME_BUTTON, ROLE_HEADING, WAITING } from './use-roles-page.ts'

const LOCKED = 'role-locked'
const HELD = 'role-held'

const LOCKED_KEY = {
  restricted_role: 'roles_locked_restricted',
  own_role: 'roles_locked_own',
  missing_rights: 'roles_cannot_give',
} as const

export interface RolePanelProps extends RolesViewProps {
  readonly role: RoleDetails
  /** Nothing on the page can be changed; PAGE_CLOSED says why. */
  readonly closed: boolean
}

export function BackToList({
  t,
  onBack,
}: {
  readonly t: Translate
  readonly onBack: () => void
}): ReactElement {
  return (
    <button type="button" className="button-quiet button-link roles-back" onClick={onBack}>
      <ChevronLeftIcon />
      {t('roles_back_to_list')}
    </button>
  )
}

/** A role that is there: what it is, why it cannot be changed or removed, and all of its boxes. */
export function RolePanel(props: RolePanelProps): ReactElement {
  const { t, user, data, names, page, role, closed } = props
  const { roles } = data
  const { refusal } = role
  const locked = refusal === null || refusal === 'forbidden' ? null : LOCKED_KEY[refusal]
  const lockedBy = closed ? PAGE_CLOSED : locked === null ? null : LOCKED
  const start = useMemo(() => rightsOf(role), [role])
  const closing = useMemo(
    () => closingOf(role, start, giveableOf(roles), lockedBy),
    [role, start, roles, lockedBy],
  )
  const cannotOpen = fieldLines(role.cannotOpen, (type) => type, { names })

  return (
    <section className="card card-plain role-panel" aria-labelledby={ROLE_HEADING}>
      <BackToList t={t} onBack={page.backToList} />
      <div className="card-header role-header">
        <div className="card-title">
          <h2 id={ROLE_HEADING} tabIndex={-1}>
            {names.role(role.id)}
          </h2>
        </div>
        {!roles.canManage || page.renaming ? null : <RoleActions {...props} lockedBy={lockedBy} />}
      </div>
      {role.description === null ? null : (
        <p>{labelText(role.description, user.locale, t('roles_unnamed'))}</p>
      )}
      {locked === null || closed ? null : (
        <p id={LOCKED} className="people-blocked">
          {t(locked)}
        </p>
      )}
      {page.renaming ? <RenameForm {...props} /> : null}
      {role.onlyAdmin && roles.canManage ? (
        <p id={ONLY_ADMIN} className="role-note">
          {t('roles_only_admin')}
        </p>
      ) : null}
      <Duties {...props} />
      <RoleFacts {...props} />
      {cannotOpen.length === 0 ? null : (
        <div className="role-note">
          <p>{t('roles_cannot_open')}</p>
          <Lines lines={cannotOpen} />
        </div>
      )}
      <Busy busy={page.changes.action.pending}>
        <RightsEditor
          t={t}
          locale={user.locale}
          roles={roles}
          names={names}
          rights={page.rightsOfRole(role.id) ?? start}
          closing={closing}
          onRights={(next) => {
            page.change(role.id, next)
          }}
        />
      </Busy>
      {page.hasEdit(role.id) && !page.renaming ? (
        <SaveBar
          t={t}
          pending={page.changes.action.pending}
          discard="roles_discard"
          said="roles_unsaved"
          onCancel={page.changes.cancel}
          onSave={() => {
            page.save(role.id)
          }}
          onDiscard={() => {
            page.drop(role.id)
          }}
        />
      ) : null}
    </section>
  )
}

function RoleActions(props: RolePanelProps & { readonly lockedBy: string | null }): ReactElement {
  const { t, page, role, closed, lockedBy } = props
  const kept = role.held.length > 0 ? HELD : role.onlyAdmin ? ONLY_ADMIN : null
  return (
    <div className="role-actions">
      <ActionButton
        kind="quiet"
        about={ROLE_HEADING}
        closedBy={closed ? PAGE_CLOSED : page.draft === null ? null : WAITING}
        onPress={() => {
          page.begin(role.id)
        }}
      >
        {t('roles_copy')}
      </ActionButton>
      <ActionButton
        kind="quiet"
        id={RENAME_BUTTON}
        about={ROLE_HEADING}
        closedBy={lockedBy}
        onPress={() => {
          page.rename(true)
        }}
      >
        {t('roles_rename')}
      </ActionButton>
      <ActionButton
        kind="quiet"
        about={ROLE_HEADING}
        closedBy={lockedBy ?? kept}
        pending={page.changes.action.pending}
        onPress={() => {
          page.changes.ask({ kind: 'change', change: { kind: 'remove', role: role.id } })
        }}
      >
        {t('roles_remove')}
      </ActionButton>
    </div>
  )
}

/** "2 etkin üye, 1 açık davet": what there is none of is not said. */
function holders(people: NonNullable<RoleDetails['people']>, t: Translate): string {
  const all = [
    ['roles_fact_active', people.active],
    ['roles_fact_inactive', people.inactive],
    ['roles_count_invitations', people.invitations],
  ] as const
  const some = all.filter(([, n]) => n > 0).map(([key, n]) => t(key, { n }))
  return some.length === 0 ? t('roles_fact_nobody') : some.join(t('list_separator'))
}

function RoleFacts({ t, role }: RolePanelProps): ReactElement {
  const { people, partyKind } = role
  const origin = role.package === null ? 'roles_fact_origin_project' : 'roles_fact_origin_package'
  return (
    <InfoList
      t={t}
      items={[
        ...(people === null ? [] : [{ term: t('roles_fact_people'), value: holders(people, t) }]),
        { term: t('roles_fact_party'), value: t(ROLE_PARTY_KEY[partyKind]) },
        { term: t('roles_fact_origin'), value: t(origin) },
      ]}
    />
  )
}

/** Where nobody could take its place: why it stays. */
function Duties({ t, data, names, role }: RolePanelProps): ReactElement | null {
  const { held } = role
  if (held.length === 0) return null
  return (
    <div className="role-note">
      {data.roles.canManage ? <p id={HELD}>{t('roles_held')}</p> : null}
      <details className="other-roles">
        <summary>{t('roles_held_heading', { n: held.length })}</summary>
        <Lines lines={dutyLines(held, { t, names })} />
      </details>
      <p className="role-hint">{t('roles_held_hint')}</p>
    </div>
  )
}
