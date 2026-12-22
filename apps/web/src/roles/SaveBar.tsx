import type { ReactElement } from 'react'
import type { MessageKey, Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'

export interface SaveBarProps {
  readonly t: Translate
  readonly pending: boolean
  readonly discard: MessageKey
  readonly onSave: () => void
  readonly onDiscard: () => void
}

/** Stays in sight while the boxes are scrolled: many changes, one press. */
export function SaveBar(props: SaveBarProps): ReactElement {
  const { t, pending, discard, onSave, onDiscard } = props
  return (
    <div className="save-bar" role="group" aria-labelledby="save-bar">
      <p id="save-bar">{t('roles_unsaved')}</p>
      <div className="save-bar-actions">
        <ActionButton kind="primary" pending={pending} onPress={onSave}>
          {t(pending ? 'roles_save_pending' : 'roles_save')}
        </ActionButton>
        <ActionButton kind="quiet" pending={pending} onPress={onDiscard}>
          {t(discard)}
        </ActionButton>
      </div>
    </div>
  )
}
