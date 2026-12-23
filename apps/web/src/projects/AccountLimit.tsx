import type { ReactElement, ReactNode } from 'react'
import type { Translate } from '../messages.ts'

export interface AccountLimitProps {
  readonly t: Translate
  /** Under the text: a way on. */
  readonly children?: ReactNode
}

/**
 * Why the person can create no company account, in the place of a button or a form that creates one
 * (decision 0017, section 8). One text for everybody: the page cannot tell which account somebody
 * created, and who was taken out of theirs must read that it still counts.
 */
export function AccountLimit({ t, children }: AccountLimitProps): ReactElement {
  return (
    <div className="empty-state">
      <h2>{t('account_limit_title')}</h2>
      <p className="muted">{t('account_limit_reached')}</p>
      {children}
    </div>
  )
}
