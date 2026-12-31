import type { ReactElement } from 'react'
import { FormAlert, type ErrorWording } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { operationName } from './operation-text.ts'
import type { AskedUndo, Undo } from './use-undo.ts'

const WORDING: ErrorWording = {
  already_reverted: 'operation_already_reverted',
  not_found: 'operation_already_reverted',
  forbidden: 'operation_forbidden',
  record_linked: 'operation_linked',
}

export interface UndoDialogProps {
  readonly t: Translate
  readonly undo: Undo
  readonly asked: AskedUndo
}

export function UndoDialog({ t, undo, asked }: UndoDialogProps): ReactElement {
  const { pending, error, isFinal } = undo
  const confirm = t(pending ? 'operation_undo_pending' : 'operation_undo')
  return (
    <ConfirmDialog
      title={t('operation_undo_title')}
      confirmLabel={isFinal ? null : confirm}
      cancelLabel={t(isFinal ? 'operation_close' : 'cancel')}
      pending={pending}
      onConfirm={undo.confirm}
      onCancel={undo.close}
    >
      <p>
        <strong>{operationName(asked.operation, t)}</strong>
      </p>
      {isFinal ? null : <p>{t('operation_undo_text')}</p>}
      <FormAlert t={t} error={error} wording={WORDING} />
    </ConfirmDialog>
  )
}
