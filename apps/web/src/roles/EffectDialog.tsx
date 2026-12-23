import type { ReactElement } from 'react'
import type { Locale, MessageKey } from '../messages.ts'
import { errorText } from '../auth/FormAlert.tsx'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { labelText } from '../ui/show.ts'
import { Lines } from './boxes.tsx'
import { EffectSummary } from './EffectSummary.tsx'
import type { Wording } from './effect-text.ts'
import { ROLES_WORDING } from './labels.ts'
import { refusalText } from './refusal-text.ts'
import type { AskedChange, RoleRequest } from './use-role-change.ts'

export interface EffectDialogProps extends Wording {
  readonly locale: Locale
  readonly asked: AskedChange
  readonly pending: boolean
  readonly onMoveTo: (role: string) => void
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

const PROBLEM = 'effect-problem'
const MOVE = 'effect-move'

const TITLE_KEY = {
  create: 'roles_effect_title_create',
  copy: 'roles_effect_title_create',
  rename: 'roles_effect_title_rename',
  grants: 'roles_effect_title_grants',
  remove: 'roles_effect_title_remove',
} as const satisfies Record<string, MessageKey>

/** The role a request is about, by the name it has or shall have. */
function nameOf(request: RoleRequest, { names, roles }: Wording, locale: Locale): string {
  if (request.kind === 'revert') return names.text(roles.lastChange?.label ?? null)
  const { change } = request
  return 'role' in change && change.kind !== 'rename'
    ? names.role(change.role)
    : 'label' in change
      ? labelText(change.label, locale, names.role(null))
      : names.role(null)
}

/** What a change does, read before it is made. Nothing has been written while this is open. */
export function EffectDialog(props: EffectDialogProps): ReactElement {
  const { asked, pending, onConfirm, onCancel, locale, t, names, roles } = props
  const wording: Wording = { t, names, roles }
  const { request, answer, again, lost } = asked
  const kind = request.kind === 'revert' ? 'revert' : request.change.kind
  const role = nameOf(request, wording, locale)
  const problem = answer?.problem ?? null
  // Where the people go is a question of its own, not something that went wrong.
  const asksWhere = kind === 'remove' && problem?.code === 'role_in_use'
  const refusal =
    problem === null || asksWhere
      ? null
      : refusalText(
          {
            code: problem.code,
            retryAfterSeconds: null,
            roleRefusal: { people: problem.people },
          },
          wording,
          { reverting: kind === 'revert' },
        )
  const confirm =
    kind === 'remove'
      ? t('roles_remove')
      : t(kind === 'revert' ? 'roles_last_undo' : 'roles_effect_confirm_save')
  const saving = pending && answer !== null

  return (
    <ConfirmDialog
      wide
      title={t(kind === 'revert' ? 'roles_effect_title_revert' : TITLE_KEY[kind], { role })}
      confirmLabel={saving ? t('roles_effect_saving') : confirm}
      cancelLabel={t('cancel')}
      pending={saving}
      closedBy={asksWhere ? MOVE : refusal !== null ? PROBLEM : answer === null ? MOVE : null}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {again ? <p className="warning">{t('roles_state_changed')}</p> : null}
      {lost === null ? null : (
        <div role="alert" className="alert">
          {errorText(t, lost, ROLES_WORDING)}
        </div>
      )}
      {kind === 'remove' && request.kind === 'change' ? (
        <MoveField {...props} asksWhere={asksWhere} />
      ) : null}
      {refusal === null ? null : (
        <div id={PROBLEM} className="effect-problem">
          <p>{refusal.main}</p>
          <Lines lines={refusal.lines} />
          {refusal.more ? <p>{t('roles_refusal_maybe_more')}</p> : null}
        </div>
      )}
      {answer === null ? (
        <p role="status">{t('roles_effect_loading')}</p>
      ) : (
        <EffectSummary {...wording} asked={asked} answer={answer} role={role} locale={locale} />
      )}
      {roles.endsInstallUndo ? <p className="warning">{t('roles_effect_warning_undo')}</p> : null}
    </ConfirmDialog>
  )
}

/** Where the active members of a role that is removed go; asked only when there are any. */
function MoveField({
  t,
  roles,
  names,
  asked,
  asksWhere,
  onMoveTo,
}: EffectDialogProps & { readonly asksWhere: boolean }): ReactElement | null {
  const { request, answer } = asked
  if (request.kind !== 'change' || request.change.kind !== 'remove') return null
  const { role, move_to: target = '' } = request.change
  if (!asksWhere && target === '') return null
  const count = answer?.people.active ?? roles.roles.find(({ id }) => id === role)?.people?.active
  return (
    <div className="field">
      <label htmlFor="effect-target">{t('roles_effect_move_label', { n: count ?? 0 })}</label>
      <div className="input-row">
        <select
          id="effect-target"
          value={target}
          disabled={answer === null}
          onChange={(event) => {
            onMoveTo(event.target.value)
          }}
        >
          <option value="">{t('roles_effect_move_choose')}</option>
          {roles.roles
            .filter(({ id, assignable }) => assignable && id !== role)
            .map(({ id }) => (
              <option key={id} value={id}>
                {names.role(id)}
              </option>
            ))}
        </select>
      </div>
      <p id={MOVE} className="field-hint">
        {asksWhere ? t('roles_effect_move_first') : null}
      </p>
    </div>
  )
}
