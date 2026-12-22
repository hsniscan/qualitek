import type { ReactElement } from 'react'
import type { Locale, Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { UndoIcon } from '../ui/icons.tsx'
import { formatDay } from '../ui/show.ts'
import { LAST_CHANGE_KEY, type LastChange } from './labels.ts'
import type { RoleNames } from './names.ts'

export interface LastChangeNoteProps {
  readonly t: Translate
  readonly locale: Locale
  readonly timeZone: string
  readonly names: RoleNames
  readonly last: LastChange | null
  readonly pending: boolean
  readonly onUndo: (patchId: string) => void
}

const OWNER_ONLY = 'last-change-owner'

/** The name is missing for somebody the people page does not show; the day still helps. */
function whenAndWho({ at, by }: LastChange, props: LastChangeNoteProps): string {
  const { t, locale, timeZone } = props
  const date = formatDay(at, locale, timeZone)
  if (by?.isMe === true) return t('roles_last_by_me', { date })
  const name = by?.name ?? null
  return name === null ? date : t('roles_last_by', { date, name })
}

/** What was changed last, by whom, and the way back; nothing before the first change. */
export function LastChangeNote(props: LastChangeNoteProps): ReactElement | null {
  const { t, names, last, pending, onUndo } = props
  if (last === null) return null
  const { canRevert, ownerOnlyUndo } = last
  return (
    <section className="last-change" aria-labelledby="last-change">
      <p>
        <strong id="last-change">{t('roles_last_heading')}</strong>{' '}
        <span id="last-change-what">
          {t(LAST_CHANGE_KEY[last.action], { role: names.text(last.label) })}
        </span>{' '}
        <span className="role-hint">{whenAndWho(last, props)}</span>
        {ownerOnlyUndo ? (
          <span id={OWNER_ONLY} className="role-hint last-change-owner">
            {t('roles_last_owner_only')}
          </span>
        ) : null}
      </p>
      {canRevert || ownerOnlyUndo ? (
        <ActionButton
          kind="secondary"
          icon={<UndoIcon />}
          about="last-change-what"
          closedBy={ownerOnlyUndo ? OWNER_ONLY : null}
          pending={pending}
          onPress={() => {
            onUndo(last.id)
          }}
        >
          {t('roles_last_undo')}
        </ActionButton>
      ) : null}
    </section>
  )
}
