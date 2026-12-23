import type { ReactElement, ReactNode } from 'react'
import type { Account } from '../api/projects-client.ts'
import type { MessageKey, Translate } from '../messages.ts'

/**
 * Why the person can create no company account (decision 0017, section 8). Somebody who was taken out
 * of the account they created may see none of their own, so theirs says that it still counts.
 */
export const accountLimitKey = (accounts: readonly Account[]): MessageKey =>
  accounts.some(({ role }) => role === 'owner') ? 'account_limit_reached' : 'account_limit_used'

export interface AccountLimitProps {
  readonly t: Translate
  readonly accounts: readonly Account[]
  /** Under the text: a way on. */
  readonly children?: ReactNode
}

/** In the place of a button or a form that creates a company account. */
export function AccountLimit({ t, accounts, children }: AccountLimitProps): ReactElement {
  return (
    <div className="empty-state">
      <h2>{t('account_limit_title')}</h2>
      <p className="muted">{t(accountLimitKey(accounts))}</p>
      {children}
    </div>
  )
}
