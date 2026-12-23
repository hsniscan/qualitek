import type { ReactElement } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { PageHeader } from '../ui/parts.tsx'
import { BackLink } from './BackLink.tsx'

/**
 * Nonexistent and no-access look the same from here (decision 0011, section 5): the page says
 * both and claims neither. Also shown for a malformed id, without asking the server.
 */
export function ProjectNotFound({ t }: { readonly t: Translate }): ReactElement {
  return (
    <>
      <PageHeader title={t('project_label')} />
      <AlertBox lines={[t('project_not_found')]} />
      <BackLink t={t} />
    </>
  )
}
