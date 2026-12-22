import type { ReactElement } from 'react'
import type { Locale, MessageKey } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { Lines } from './boxes.tsx'
import { dutyLines, fieldLines, rightLines, type EffectLine, type Wording } from './effect-text.ts'
import { SCOPE_KEY } from './labels.ts'
import type { AskedChange, EffectAnswer } from './use-role-change.ts'

export interface EffectSummaryProps extends Wording {
  readonly asked: AskedChange
  readonly answer: EffectAnswer
  /** The name of the role it is about. */
  readonly role: string
  readonly locale: Locale
}

/** A new role reaches everything for the first time; of one that is there, it says what is new. */
const opensKey = ({ change, wider, scope }: EffectAnswer['effect']): MessageKey => {
  if (change === 'added') return 'roles_effect_opens_new'
  return wider && scope.after === 'all' ? 'roles_scope_effect_opens' : 'roles_effect_opens'
}

function Part({
  title,
  lines,
}: {
  readonly title: string
  readonly lines: readonly EffectLine[]
}): ReactElement | null {
  if (lines.length === 0) return null
  return (
    <div className="effect-part">
      <h3>{title}</h3>
      <Lines lines={lines} />
    </div>
  )
}

/** Gains, losses and what else follows, in the order somebody needs to read them. */
export function EffectSummary(props: EffectSummaryProps): ReactElement {
  const { asked, answer, t, names, roles } = props
  const wording: Wording = { t, names, roles }
  const { effect } = answer
  const kind = asked.request.kind === 'revert' ? 'revert' : asked.request.change.kind
  const [gained, lost] = [rightLines(effect.gained, wording), rightLines(effect.lost, wording)]
  const { before, after } = effect.scope
  const isNew = effect.change === 'added'
  const quiet = gained.length === 0 && lost.length === 0 && before === after
  const opens = fieldLines(effect.opensHidden, (type) => t(opensKey(effect), { type }), wording)
  const starts = fieldLines(
    effect.startsHidden,
    (type) => t('roles_effect_starts_hidden', { type }),
    wording,
  )
  // The plain copy says what this role leaves behind; its places as a person only it would have got.
  const copied = asked.copy?.effect ?? effect
  const persons = (asked.copy?.effect.gained ?? []).flatMap((right) =>
    right.kind === 'list' && right.list === 'person' ? [names.place(right.labels)] : [],
  )

  return (
    <div className="effect">
      {kind === 'rename' ? <Renamed {...props} /> : null}
      <People {...props} />
      {isNew && after !== null ? (
        <p>{t('roles_scope_effect_new', { after: t(SCOPE_KEY[after]) })}</p>
      ) : null}
      {!isNew && before !== null && after !== null && before !== after ? (
        <p className={effect.wider ? 'warning' : undefined}>
          {t('roles_scope_effect', { before: t(SCOPE_KEY[before]), after: t(SCOPE_KEY[after]) })}
        </p>
      ) : null}
      {after === 'assigned' && before !== after ? (
        <p className="role-hint">{t('roles_assigned_note')}</p>
      ) : null}
      {quiet && kind !== 'remove' ? (
        <p>{t(isNew ? 'roles_effect_no_rights' : 'roles_effect_nothing')}</p>
      ) : null}
      {opens.length === 0 ? null : (
        <div className="effect-part effect-warns">
          <Lines lines={opens} />
          <p className="role-hint">{t('roles_effect_opens_hint')}</p>
        </div>
      )}
      <Part
        title={t(
          !isNew
            ? 'roles_effect_gained'
            : kind === 'revert'
              ? 'roles_effect_comes_back'
              : 'roles_effect_given',
        )}
        lines={gained}
      />
      {effect.change === 'removed' ? (
        lost.length === 0 ? null : (
          <details className="other-roles">
            <summary>{t('roles_effect_goes')}</summary>
            <Lines lines={lost} />
          </details>
        )
      ) : (
        <Part title={t('roles_effect_lost')} lines={lost} />
      )}
      {starts.length === 0 ? null : (
        <div className="effect-part">
          <Lines lines={starts} />
          <p className="role-hint">{t('roles_effect_starts_hidden_hint')}</p>
        </div>
      )}
      <Part
        title={t('roles_effect_cannot_open')}
        lines={fieldLines(effect.cannotOpen, (type) => type, wording)}
      />
      <Part title={t('roles_effect_dropped')} lines={rightLines(copied.dropped, wording)} />
      <Part title={t('roles_effect_duties_left')} lines={dutyLines(copied.dutiesLeft, wording)} />
      {persons.length === 0 ? null : (
        <p className="role-hint">
          {t('roles_effect_person_lists')} {persons.join(t('list_separator'))}
        </p>
      )}
      <Part title={t('roles_effect_emptied')} lines={dutyLines(effect.emptied, wording)} />
      <Part title={t('roles_effect_filled')} lines={dutyLines(effect.filled, wording)} />
      {answer.ownerOnlyUndo ? <p className="warning">{t('roles_effect_owner_only')}</p> : null}
      {kind === 'revert' && roles.lastChange?.action === 'remove' ? (
        <p>{t('roles_effect_revert_people')}</p>
      ) : null}
      {kind === 'revert' ? <p>{t('roles_effect_once')}</p> : null}
    </div>
  )
}

function Renamed({ t, names, asked, role, locale }: EffectSummaryProps): ReactElement | null {
  if (asked.request.kind !== 'change' || asked.request.change.kind !== 'rename') return null
  const { change } = asked.request
  const before = names.role(change.role)
  const after = labelText(change.label, locale, before)
  return (
    <p>
      {before === after
        ? t('roles_effect_description_only', { role })
        : t('roles_effect_renamed', { before, after })}
    </p>
  )
}

/** Who is touched by it: they have the role, or they have to go somewhere. */
function People({ t, names, asked, answer }: EffectSummaryProps): ReactElement | null {
  const { effect, people } = answer
  if (effect.change === 'added') return null
  const { active, inactive, invitations } = people
  if (active + inactive + invitations === 0) return <p>{t('roles_effect_nobody')}</p>
  if (effect.change !== 'removed') return <p>{t('roles_effect_people', people)}</p>
  const { request } = asked
  const target =
    request.kind === 'change' && request.change.kind === 'remove'
      ? request.change.move_to
      : undefined
  return (
    <ul className="effect-people">
      {active === 0 || target === undefined ? null : (
        <li>{t('roles_effect_moved', { n: active, role: names.role(target) })}</li>
      )}
      {inactive === 0 ? null : <li>{t('roles_effect_cleared', { n: inactive })}</li>}
      {invitations === 0 ? null : <li>{t('roles_effect_revoked', { n: invitations })}</li>}
    </ul>
  )
}
