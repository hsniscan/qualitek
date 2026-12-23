import type { ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { accountPath, followLink, PATHS } from '../routing/routing.ts'
import { ChevronLeftIcon } from '../ui/icons.tsx'

export function BackLink({
  t,
  top = false,
  accountId = null,
}: {
  readonly t: Translate
  /** Above the heading: close to it, so the way back is in reach without scrolling. */
  readonly top?: boolean
  /** To the page of this company account; without it, to the project list. */
  readonly accountId?: string | null
}): ReactElement {
  return (
    <p className={top ? 'back-link back-link-top' : 'back-link'}>
      <a href={accountId === null ? PATHS.home : accountPath(accountId)} onClick={followLink}>
        <ChevronLeftIcon />
        {t(accountId === null ? 'back_to_projects' : 'account_page_back')}
      </a>
    </p>
  )
}
