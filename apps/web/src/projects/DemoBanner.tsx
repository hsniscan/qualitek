import type { ReactElement } from 'react'
import type { ProjectView } from '../api/projects-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { FlaskIcon, RestartIcon } from '../ui/icons.tsx'
import { PageHeader } from '../ui/parts.tsx'
import { BackLink } from './BackLink.tsx'
import { DEMO_WORDING, useDemoLate, type DemoOpening } from './use-demo.ts'

export interface DemoBannerProps {
  readonly t: Translate
  readonly view: ProjectView
  readonly opening: DemoOpening
  readonly onAsk: () => void
}

/** Over every page of the demo project (decision 0026, section 5). */
export function DemoBanner({ t, view, opening, onAsk }: DemoBannerProps): ReactElement {
  const { error, alertRef } = opening.action
  return (
    <>
      <div className="demo-banner">
        <FlaskIcon />
        <p>
          <strong>{t('demo_banner_title')}</strong> {t('demo_banner_text')}{' '}
          {t('demo_banner_missing')}
        </p>
        {view.access.accountRole === 'owner' ? (
          <ActionButton kind="secondary" icon={<RestartIcon />} onPress={onAsk}>
            {t('demo_restart')}
          </ActionButton>
        ) : null}
      </div>
      <FormAlert t={t} error={error} alertRef={alertRef} wording={DEMO_WORDING} />
    </>
  )
}

export interface DemoRestartDialogProps {
  readonly t: Translate
  readonly pending: boolean
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

/** Asked before everything in the demo project goes for good. */
export function DemoRestartDialog(props: DemoRestartDialogProps): ReactElement {
  const { t, pending, onConfirm, onCancel } = props
  return (
    <ConfirmDialog
      title={t('demo_restart_title')}
      confirmLabel={t(pending ? 'demo_opening' : 'demo_restart')}
      cancelLabel={t('cancel')}
      pending={pending}
      isDeleting
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>{t('demo_restart_text')}</p>
      <p>{t(pending ? 'demo_opening_note' : 'demo_restart_others')}</p>
    </ConfirmDialog>
  )
}

/** The project is gone, and whether another has taken its place nobody could say: that, and not that it is missing. */
export function DemoUnanswered({
  t,
  opening,
}: Pick<DemoBannerProps, 't' | 'opening'>): ReactElement {
  const { error, alertRef } = opening.action
  return (
    <>
      <PageHeader title={t('project_label')} />
      <FormAlert t={t} error={error} alertRef={alertRef} wording={DEMO_WORDING} />
      <BackLink t={t} />
    </>
  )
}

/** In place of every page of one that is not full: what is there must not be taken for all of it. */
export function DemoUnfilled({ t, view, opening }: Omit<DemoBannerProps, 'onAsk'>): ReactElement {
  const { id, name, accountId } = view.project
  const { action, open } = opening
  const isLate = useDemoLate() && !action.pending
  return (
    <>
      <PageHeader title={name} />
      <FormAlert t={t} error={action.error} alertRef={action.alertRef} wording={DEMO_WORDING} />
      <p role="status">
        {isLate
          ? `${t('demo_failed')} ${t('demo_failed_note')}`
          : `${t('demo_opening')} ${t('demo_opening_note')}`}
      </p>
      {view.access.accountRole === 'owner' && (isLate || action.pending) ? (
        <p>
          <ActionButton
            kind="primary"
            pending={action.pending}
            onPress={() => {
              open(accountId, id)
            }}
          >
            {t(action.pending ? 'demo_opening' : 'demo_again')}
          </ActionButton>
        </p>
      ) : null}
      <BackLink t={t} />
    </>
  )
}
