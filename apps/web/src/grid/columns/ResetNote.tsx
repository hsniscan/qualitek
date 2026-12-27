import type { ReactElement } from 'react'
import type { Translate } from '../../messages.ts'
import { PeopleIcon } from '../../ui/icons.tsx'

export interface ResetNoteProps {
  readonly t: Translate
  /** They know; the note goes. */
  readonly onSeen: () => void
}

/** That everybody has another arrangement of the table now, and this person's own is gone (decision 0031, 6b-6). */
export function ResetNote({ t, onSeen }: ResetNoteProps): ReactElement {
  return (
    <div className="columns-reset">
      <PeopleIcon />
      <p role="status">
        <b>{t('columns_changed')}</b> {t('columns_changed_text')}
      </p>
      <button
        type="button"
        className="button-secondary"
        onClick={(event) => {
          // This button goes: they go on at "Sütunlar", of which it speaks.
          const panel = event.currentTarget.closest('.grid-panel')
          panel?.querySelector<HTMLElement>('.grid-columns button')?.focus()
          onSeen()
        }}
      >
        {t('columns_changed_seen')}
      </button>
    </div>
  )
}
