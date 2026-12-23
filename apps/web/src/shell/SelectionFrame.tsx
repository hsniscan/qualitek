import type { ReactElement } from 'react'
import { FormAlert } from '../auth/FormAlert.tsx'
import { followLink, PATHS } from '../routing/routing.ts'
import { BrandMark } from '../ui/BrandMark.tsx'
import type { AppShellProps } from './AppShell.tsx'
import { initials } from './initials.ts'
import { useSignOut } from './use-sign-out.ts'

/**
 * The frame of the pages where a project is chosen, not worked in (decision 0017, section 1): one
 * navy strip with the product name, the person and sign-out, no menu, and the page in the middle.
 */
export function SelectionFrame({ t, user, onSignOut, children }: AppShellProps): ReactElement {
  const { pending, error, start } = useSignOut(onSignOut)
  return (
    <div className="selection-shell">
      <header className="strip">
        <a className="brand" href={PATHS.home} onClick={followLink}>
          <BrandMark />
          <span className="brand-name">{t('app_title')}</span>
        </a>
        <div className="strip-account" aria-label={t('account_label')} role="group">
          <span
            className="strip-person"
            title={[user.displayName, user.email].join(t('list_separator'))}
          >
            <span className="avatar" aria-hidden="true">
              {initials(user.displayName, user.locale)}
            </span>
            <span className="strip-name">{user.displayName}</span>
          </span>
          <button type="button" className="button-frame" disabled={pending} onClick={start}>
            {t(pending ? 'sign_out_pending' : 'sign_out')}
          </button>
        </div>
      </header>
      <main className="content">
        <div className="selection-page">
          <FormAlert t={t} error={error} />
          {children}
        </div>
      </main>
    </div>
  )
}
