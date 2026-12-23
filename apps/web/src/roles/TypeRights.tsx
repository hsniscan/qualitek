import { useState, type ReactElement } from 'react'
import type { RecordAction } from '../api/role-parts.ts'
import { ChevronRightIcon } from '../ui/icons.tsx'
import { CannotGive, Disclosure, RightBox } from './boxes.tsx'
import { shareOf } from './closing.ts'
import { FieldRights } from './FieldRights.tsx'
import { actionsOf, countFields, withAction, type RecordType } from './grants.ts'
import { ACTION_KEY } from './names.ts'
import type { RightsEditorProps } from './RightsEditor.tsx'

export interface TypeRightsProps extends RightsEditorProps {
  readonly type: RecordType
  /** The module of the table is open to the role. */
  readonly isOn: boolean
  /** The fields a search has found; null: all of them, once they are opened. */
  readonly found: ReadonlySet<string> | null
}

/** One table: what may be done with its records, and behind a button field by field. */
export function TypeRights(props: TypeRightsProps): ReactElement {
  const { t, names, rights, closing, onRights, type, isOn, found } = props
  const [open, setOpen] = useState(false)
  const nameId = `type-${type.id}`
  const fieldsId = `${nameId}-fields`
  const reason = `${nameId}-reason`
  const now = actionsOf(rights, type.id)
  // In a closed module the other actions mean nothing; they are kept for the day it is opened.
  const actions: readonly RecordAction[] = isOn ? type.actions : ['read']
  const cannot =
    closing.all === null && actions.some((action) => closing.action(type, action, rights))
  const hasFields = isOn && now.includes('read')
  const { hidden, readOnly } = countFields(rights, type)
  return (
    <div role="group" aria-labelledby={nameId} className="type">
      <span id={nameId} className="type-name">
        {names.type(type.id)}
      </span>
      <div className="right-boxes">
        {actions.map((action) => (
          <RightBox
            key={action}
            label={t(isOn ? ACTION_KEY[action] : 'roles_action_linked')}
            share={shareOf(now.includes(action) ? 1 : 0, 1)}
            closedBy={closing.all ?? (closing.action(type, action, rights) ? reason : null)}
            onChange={(on) => {
              onRights(withAction(rights, type, action, on))
            }}
          />
        ))}
      </div>
      {cannot ? <CannotGive t={t} id={reason} /> : null}
      {isOn && now.includes('assign') ? (
        <p className="role-hint">{t('roles_assign_later')}</p>
      ) : null}
      {hasFields && found === null ? (
        <Disclosure
          open={open}
          controls={fieldsId}
          about={names.type(type.id)}
          onToggle={() => {
            setOpen((was) => !was)
          }}
        >
          <ChevronRightIcon />
          {t('roles_fields_open', { n: type.fields.length })}
          {hidden === 0 ? null : (
            <span className="field-count">{t('roles_fields_hidden', { n: hidden })}</span>
          )}
          {readOnly === 0 ? null : (
            <span className="field-count">{t('roles_fields_read_only', { n: readOnly })}</span>
          )}
        </Disclosure>
      ) : null}
      {hasFields && (open || found !== null) ? <FieldRights {...props} id={fieldsId} /> : null}
    </div>
  )
}
