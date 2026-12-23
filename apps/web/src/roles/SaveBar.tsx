import type { ReactElement } from 'react'
import type { MessageKey, Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'

export interface SaveBarProps {
  readonly t: Translate
  readonly pending: boolean
  readonly discard: MessageKey
  /** What waits to be saved. */
  readonly said: MessageKey
  readonly onSave: () => void
  readonly onDiscard: () => void
  /** Gives up the summary that is being prepared; what was changed stays. */
  readonly onCancel: () => void
}

/** Stays in sight while the boxes are scrolled: many changes, one press. */
export function SaveBar(props: SaveBarProps): ReactElement {
  const { t, pending, discard, said, onSave, onDiscard, onCancel } = props
  return (
    <div className="save-bar" role="group" aria-labelledby="save-bar">
      <p id="save-bar">{t(said)}</p>
      <div className="save-bar-actions">
        <ActionButton kind="primary" pending={pending} onPress={onSave}>
          {t(pending ? 'roles_save_pending' : 'roles_save')}
        </ActionButton>
        <ActionButton kind="quiet" onPress={pending ? onCancel : onDiscard}>
          {t(pending ? 'cancel' : discard)}
        </ActionButton>
      </div>
    </div>
  )
}
