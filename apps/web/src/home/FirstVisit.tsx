import type { ReactElement } from 'react'
import { WaitForInvitation } from '../invite/WaitForInvitation.tsx'
import type { Translate } from '../messages.ts'
import { PATHS } from '../routing/routing.ts'
import { BuildingIcon, MailIcon } from '../ui/icons.tsx'
import { LinkButton } from '../ui/parts.tsx'
import { IconTile } from '../ui/rows.tsx'

const STEPS = ['welcome_step_account', 'welcome_step_project', 'welcome_step_people'] as const

export interface FirstVisitProps {
  readonly t: Translate
  readonly email: string
  readonly canCreateAccount: boolean
}

/**
 * For somebody without a company account and without a project (decision 0017, section 4): the two
 * ways to begin, side by side. Neither closes the other. Who may open no company account reads why in
 * the place of the button.
 */
export function FirstVisit({ t, email, canCreateAccount }: FirstVisitProps): ReactElement {
  return (
    <div className="ways">
      <section className="card way" aria-labelledby="way-company">
        <IconTile>
          <BuildingIcon />
        </IconTile>
        <h2 id="way-company">{t('welcome_company_heading')}</h2>
        {canCreateAccount ? (
          <>
            <p className="muted">{t('welcome_company_text')}</p>
            <ol className="way-steps">
              {STEPS.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ol>
            <LinkButton kind="primary" href={PATHS.accountNew}>
              {t('account_create')}
            </LinkButton>
          </>
        ) : (
          <>
            <p>{t('account_limit_title')}</p>
            <p className="muted">{t('account_limit_reached')}</p>
          </>
        )}
      </section>
      <section className="card way" aria-labelledby="way-invitation">
        <IconTile>
          <MailIcon />
        </IconTile>
        <h2 id="way-invitation">{t('welcome_invitation_heading')}</h2>
        <p className="muted">{t('welcome_invitation_text')}</p>
        <WaitForInvitation t={t} email={email} />
        <p className="muted">{t('welcome_invitation_missing')}</p>
      </section>
    </div>
  )
}
