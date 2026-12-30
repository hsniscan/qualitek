import type { ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { FlaskIcon } from '../ui/icons.tsx'

export interface DemoOfferProps {
  readonly t: Translate
  readonly accountId: string
  readonly pending: boolean
  readonly onOpen: () => void
}

/** The last row of a company account without a demo project: a way to try the program (decision 0026, section 5). */
export function DemoOffer({ t, accountId, pending, onOpen }: DemoOfferProps): ReactElement {
  const aboutId = `demo-offer-${accountId}`
  return (
    <div className="demo-offer">
      <FlaskIcon />
      <div className="demo-offer-text">
        <p className="demo-offer-title">{t('demo_offer_title')}</p>
        {pending ? null : <p id={aboutId}>{t('demo_offer_text')}</p>}
        <p role="status">{pending ? t('demo_opening_note') : null}</p>
      </div>
      <ActionButton kind="secondary" about={aboutId} pending={pending} onPress={onOpen}>
        {t(pending ? 'demo_opening' : 'demo_open')}
      </ActionButton>
    </div>
  )
}
