import type { ReactElement } from 'react'
import { CannotGive, RightBox } from './boxes.tsx'
import { shareOf, type Share } from './closing.ts'
import {
  namesWhatIsSeen,
  hasModule,
  sees,
  unseenTarget,
  waitsForUpdate,
  withSeen,
  withWritten,
  writes,
  writesRecords,
  type Field,
  type FieldPart,
} from './grants.ts'
import { isFilledIn } from './names.ts'
import type { TypeRightsProps } from './TypeRights.tsx'

interface FieldRightsProps extends TypeRightsProps {
  readonly id: string
}

/** The fields of a table in two columns: seen, and changed. */
export function FieldRights(props: FieldRightsProps): ReactElement {
  const { t, names, rights, closing, type, found, id } = props
  const canWrite = writesRecords(rights, type.id)
  const fields = type.fields.filter(({ path }) => found === null || found.has(path))
  const reason = `${id}-reason`
  const parts = fields.flatMap((field) => [field, ...field.parts])
  const cannot =
    closing.all === null &&
    parts.some(
      (part) =>
        closing.seeing(type.id, part) ||
        (canWrite && part.writers !== 'platform' && closing.writing(type.id, part)),
    )
  return (
    <div id={id} className="fields">
      <p className="role-hint">
        {t(
          namesWhatIsSeen(rights.grants, type.id)
            ? 'roles_fields_named_hint'
            : 'roles_fields_worked_out_hint',
        )}
        {canWrite ? null : ` ${t('roles_fields_no_writing')}`}
      </p>
      {cannot ? <CannotGive t={t} id={reason} /> : null}
      <div className="field-head" aria-hidden="true">
        <span>{t('roles_fields_seen')}</span>
        {canWrite ? <span>{t('roles_fields_written')}</span> : null}
      </div>
      <ul className="field-list" aria-label={t('roles_fields_of', { type: names.type(type.id) })}>
        {fields.map((field) => (
          <li key={field.path}>
            <FieldRow {...props} field={field} part={field} canWrite={canWrite} reason={reason} />
            {field.parts.length === 0 ? null : (
              <ul className="field-list">
                {field.parts.map((part) => (
                  <li key={part.path}>
                    <FieldRow
                      {...props}
                      field={field}
                      part={part}
                      canWrite={canWrite}
                      reason={reason}
                    />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

interface FieldRowProps extends FieldRightsProps {
  readonly field: Field
  /** The field itself, or one inside it. */
  readonly part: FieldPart
  readonly canWrite: boolean
  readonly reason: string
}

/** Of a group or a table the parts together; a link is something to see by itself. */
function shareSeen({ rights, type, field, part }: FieldRowProps): Share {
  if (part !== field || field.parts.length === 0)
    return shareOf(sees(rights, type.id, part) ? 1 : 0, 1)
  const seen = field.parts.filter((one) => sees(rights, type.id, one)).length
  const isSeen = sees(rights, type.id, field)
  if (field.kind !== 'link') return isSeen ? shareOf(seen, field.parts.length) : 'none'
  return isSeen ? shareOf(seen + 1, field.parts.length + 1) : 'none'
}

/** What the role can change as things stand, whatever is saved for a link it has no use of. */
function shareWritten({ rights, type, field, part }: FieldRowProps): Share {
  const own = part === field ? field.parts.filter(({ writers }) => writers !== 'platform') : []
  const all = own.length === 0 ? [part] : own
  const open = all.filter(
    (one) => writes(rights, type.id, one) && unseenTarget(rights, field, one) === null,
  )
  return shareOf(open.length, all.length)
}

/** Why the box for writing stays closed whatever the person may give, or what is special about it. */
function writingNote(
  props: FieldRowProps,
  last: boolean,
): { text: string; closes: boolean } | null {
  const { t, names, roles, rights, type, field, part } = props
  if (waitsForUpdate(rights, type.id, part)) {
    return { text: t('roles_field_needs_update'), closes: true }
  }
  const target = unseenTarget(rights, field, part)
  if (target !== null) {
    const module = roles.types.find(({ id }) => id === target)?.module ?? null
    const about = {
      type: names.type(target),
      box: t(hasModule(rights, module) ? 'roles_action_read' : 'roles_action_linked'),
    }
    const isSaved = writes(rights, type.id, part)
    return {
      text: t(isSaved ? 'roles_field_target_unseen' : 'roles_field_needs_target', about),
      closes: true,
    }
  }
  if (part.writers !== 'listed') return null
  return { text: t(last ? 'roles_field_last_writer' : 'roles_field_listed'), closes: last }
}

function FieldRow(props: FieldRowProps): ReactElement {
  const { t, names, rights, closing, onRights, type, field, part, canWrite, reason } = props
  const name = part === field ? names.fieldPart(part) : names.field(type.id, part.path)
  const infoId = `field-${type.id}-${part.path}`
  const written = shareWritten(props)
  const last = closing.lastWriter(type.id, part.path) && written === 'all'
  // A group whose parts are all filled in by the program has nothing to change either.
  const isPlatform = isFilledIn(part)
  const note = isPlatform || !canWrite ? null : writingNote(props, last)
  const info = [
    part.alwaysSeen ? t('roles_field_always_seen') : null,
    isPlatform && canWrite ? t('roles_field_platform') : null,
    note?.text ?? null,
  ].filter((text) => text !== null)
  const about = info.length === 0 ? undefined : infoId
  return (
    <div className="field-row">
      <span className="field-name">
        {names.fieldPart(part)}{' '}
        {about === undefined ? null : (
          <span id={infoId} className="role-hint">
            {info.join(t('list_separator'))}
          </span>
        )}
      </span>
      <RightBox
        label={null}
        name={t('roles_field_box_seen', { field: name })}
        share={shareSeen(props)}
        closedBy={
          closing.all ?? (part.alwaysSeen ? infoId : closing.seeing(type.id, part) ? reason : null)
        }
        onChange={(on) => {
          onRights(withSeen(rights, type.id, field, { path: part.path, on }))
        }}
      />
      {!canWrite ? null : isPlatform ? (
        <span />
      ) : (
        <RightBox
          label={null}
          name={t('roles_field_box_written', { field: name })}
          share={written}
          closedBy={
            closing.all ??
            (note?.closes === true ? infoId : closing.writing(type.id, part) ? reason : null)
          }
          describedBy={about}
          onChange={(on) => {
            onRights(withWritten(rights, type.id, field, { part, on }))
          }}
        />
      )}
    </div>
  )
}
