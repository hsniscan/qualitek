import { useEffect, useRef, type ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { markRolesLoaded } from '../perf.ts'
import { EffectDialog } from './EffectDialog.tsx'
import { LastChangeNote } from './LastChangeNote.tsx'
import type { RoleNames } from './names.ts'
import { NewRolePanel } from './NewRolePanel.tsx'
import { RefusalAlert } from './RefusalAlert.tsx'
import { RoleList } from './RoleList.tsx'
import { RolePanel } from './RolePanel.tsx'
import type { RolesData } from './use-roles.ts'
import { NEW, PAGE_CLOSED, ROLE_HEADING, type RolesPageState } from './use-roles-page.ts'

export interface RolesViewProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly data: RolesData
  readonly names: RoleNames
  /** The project's own: the day of the last change is told in it. */
  readonly timeZone: string
  readonly page: RolesPageState
}

/** The list on one side, the role that is open on the other; on a phone one of the two at a time. */
export function RolesView(props: RolesViewProps): ReactElement {
  const { t, user, data, names, timeZone, page } = props
  const { roles } = data
  const { place, draft, inside, changes } = page
  const listRef = useRef<HTMLDivElement>(null)
  const role = roles.roles.find(({ id }) => id === place) ?? roles.roles[0]
  const isNew = place === NEW && draft !== null
  const open = isNew ? NEW : (role?.id ?? null)
  const closed =
    roles.projectStatus === 'archived'
      ? 'roles_project_archived'
      : !roles.canManage
        ? 'roles_view_only'
        : roles.outdated
          ? 'error_definition_outdated'
          : null
  const wording = { t, names, roles }

  useEffect(() => {
    markRolesLoaded()
  }, [])
  // Where the list gives its place to the role, the button that was pressed is gone with it.
  useEffect(() => {
    if (!inside || listRef.current?.getClientRects().length !== 0) return
    if (document.activeElement?.matches('input') === true) return
    document.getElementById(ROLE_HEADING)?.focus()
  }, [inside, place])

  return (
    <>
      {closed === null ? null : (
        <p id={PAGE_CLOSED} className="people-blocked">
          {t(closed)}
        </p>
      )}
      {roles.endsInstallUndo && closed === null ? (
        <p className="role-note">{t('roles_first_change')}</p>
      ) : null}
      <LastChangeNote
        t={t}
        locale={user.locale}
        timeZone={timeZone}
        names={names}
        last={roles.lastChange}
        pending={changes.action.pending}
        onUndo={(patchId) => {
          changes.ask({ kind: 'revert', patchId })
        }}
      />
      <RefusalAlert
        {...wording}
        action={changes.action}
        closedModules={page.closedHere(open)}
        retry={changes.retry}
      />
      <AlertBox lines={page.lostEdit ? [t('roles_role_gone')] : []} />
      <div className="roles" data-inside={inside}>
        <div ref={listRef} className="roles-list">
          <RoleList {...props} open={open} />
        </div>
        <div className="roles-open">
          {isNew ? (
            <NewRolePanel {...props} draft={draft} />
          ) : role === undefined ? null : (
            <RolePanel key={role.id} {...props} role={role} closed={closed !== null} />
          )}
        </div>
      </div>
      {changes.asked === null ? null : (
        <EffectDialog
          {...wording}
          locale={user.locale}
          asked={changes.asked}
          pending={changes.action.pending}
          onMoveTo={changes.moveTo}
          onConfirm={changes.confirm}
          onCancel={changes.cancel}
        />
      )}
    </>
  )
}
