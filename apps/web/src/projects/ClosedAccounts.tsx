import type { ReactElement } from 'react'
import type { ClosedAccount } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { ItemRow, RowList } from '../ui/rows.tsx'
import { reopenMoment } from './use-account-closing.ts'

export interface ClosedAccountsProps {
  readonly t: Translate
  readonly locale: Locale
  readonly accounts: readonly ClosedAccount[]
  readonly pending: boolean
  readonly onReopen: (account: ClosedAccount) => void
}

/** The person's own closed company accounts, while they can be opened again (decision 0026, section 6). */
export function ClosedAccounts(props: ClosedAccountsProps): ReactElement {
  const { t, locale, accounts, pending, onReopen } = props
  return (
    <>
      <RowList className="deleted-projects">
        {accounts.map((account) => {
          const nameId = `closed-${account.id}-name`
          return (
            <ItemRow
              key={account.id}
              name={<span id={nameId}>{account.name}</span>}
              detail={t('closed_account_until', {
                when: reopenMoment(account.reopenUntil, locale),
              })}
              aside={
                <ActionButton
                  kind="secondary"
                  about={nameId}
                  pending={pending}
                  onPress={() => {
                    onReopen(account)
                  }}
                >
                  {t('account_reopen')}
                </ActionButton>
              }
            />
          )
        })}
      </RowList>
      <p className="card-note">{t('closed_accounts_note')}</p>
    </>
  )
}
