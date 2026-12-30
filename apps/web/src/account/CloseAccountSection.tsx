import type { ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'

export interface CloseAccountSectionProps {
  readonly t: Translate
  /** Every project that is not deleted: the archived ones and the demo project too. */
  readonly projectCount: number
  readonly pending: boolean
  /** Asks about it first. */
  readonly onClose: () => void
}

/** The way to close a company account, or why there is none yet (decision 0026, section 6). */
export function CloseAccountSection(props: CloseAccountSectionProps): ReactElement {
  const { t, projectCount, pending, onClose } = props
  const isBlocked = projectCount > 0
  return (
    <SectionCard
      header="strip"
      className="account-part"
      headingId="account-close-heading"
      title={t('account_close_heading')}
    >
      <div className="account-close">
        <div className="account-close-text">
          <p>
            {isBlocked ? t('account_close_blocked', { n: projectCount }) : t('account_close_text')}
          </p>
          <p className="muted">
            {t(isBlocked ? 'account_close_blocked_note' : 'account_close_text_note')}
          </p>
        </div>
        {isBlocked ? null : (
          <ActionButton kind="secondary" pending={pending} onPress={onClose}>
            {t('account_close')}
          </ActionButton>
        )}
      </div>
    </SectionCard>
  )
}
