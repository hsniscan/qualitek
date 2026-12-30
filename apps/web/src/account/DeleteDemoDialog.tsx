import type { ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'

export interface DeleteDemoDialogProps {
  readonly t: Translate
  readonly pending: boolean
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

/** The demo project goes for good, and nobody else has written in it: only yes or no is asked (decision 0026, section 5). */
export function DeleteDemoDialog(props: DeleteDemoDialogProps): ReactElement {
  const { t, pending, onConfirm, onCancel } = props
  return (
    <ConfirmDialog
      title={t('demo_delete_title')}
      confirmLabel={t(pending ? 'project_delete_pending' : 'project_delete')}
      cancelLabel={t('cancel')}
      pending={pending}
      isDeleting
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>{t('demo_delete_text')}</p>
      <p>{t('demo_restart_others')}</p>
    </ConfirmDialog>
  )
}
