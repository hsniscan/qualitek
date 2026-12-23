import { useState, type ReactElement } from 'react'
import type { AccountPeople } from '../api/account-people-client.ts'
import type { ProjectSummary } from '../api/projects-client.ts'
import { TextField } from '../auth/TextField.tsx'
import type { Locale, Translate } from '../messages.ts'
import { sameName } from '../projects/same-name.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { formatDay } from '../ui/show.ts'
import { crowdOf } from './people-summary.ts'

const FORM_ID = 'project-delete'
/** The hint under the field: it says why the button is closed (TextField names it so). */
const HINT_ID = `${FORM_ID}-name-hint`

export interface DeleteProjectDialogProps {
  readonly t: Translate
  readonly locale: Locale
  readonly project: ProjectSummary
  /** Null while they are not known; the question does not wait for them. */
  readonly people: AccountPeople | null
  readonly pending: boolean
  readonly onConfirm: (written: string) => void
  readonly onCancel: () => void
}

/**
 * Asked before a project is deleted (decision 0026, sections 2 and 3): which one it is, for two may
 * have the same name, who is in it, and its name written out.
 */
export function DeleteProjectDialog(props: DeleteProjectDialogProps): ReactElement {
  const { t, locale, project, people, pending, onConfirm, onCancel } = props
  const [written, setWritten] = useState('')
  const { name, code, createdAt, timezone } = project
  const crowd = people === null ? null : crowdOf(people, project.id)
  return (
    <ConfirmDialog
      title={t('project_delete_title', { name })}
      confirmLabel={t(pending ? 'project_delete_pending' : 'project_delete_confirm')}
      cancelLabel={t('cancel')}
      pending={pending}
      closedBy={sameName(written, name) ? null : HINT_ID}
      onConfirm={() => {
        onConfirm(written)
      }}
      onCancel={onCancel}
    >
      <p className="muted">
        {code === null ? null : <>{t('project_delete_code', { code })} </>}
        {t('project_delete_created', { day: formatDay(createdAt, locale, timezone) })}
      </p>
      <p>
        {crowd === null ? null : (
          <>{t(crowd.parties === 0 ? 'project_delete_people' : 'project_delete_crowd', crowd)} </>
        )}
        {t('project_delete_closes')}
      </p>
      <p className="warning">{t('project_delete_records')}</p>
      <p>{t('project_delete_kept')}</p>
      <TextField
        t={t}
        formId={FORM_ID}
        inputRef={() => () => undefined}
        field="name"
        label={t('project_delete_name_label')}
        hint={t('project_delete_name_hint')}
        value={written}
        onValue={setWritten}
        rule={undefined}
        invalid={false}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
    </ConfirmDialog>
  )
}
