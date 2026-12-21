import { useState, type ReactElement } from 'react'
import type { AuthClient, AuthUser } from '../api/auth-client.ts'
import type { ErrorCode, FormField } from '../api/contract.ts'
import type { Translate } from '../messages.ts'
import { followLink, PATHS } from '../routing/routing.ts'
import { PageHeading } from '../ui/page-heading.tsx'
import { FormAlert, noticeError } from './FormAlert.tsx'
import { PasswordField, TextField } from './TextField.tsx'
import { useAuthForm } from './use-auth-form.ts'
import { checkLogin, trimAsciiSpace } from './validation.ts'

const ORDER: readonly FormField[] = ['email', 'password']
const FORM_ID = 'login'

export interface LoginPageProps {
  readonly t: Translate
  readonly client: AuthClient
  readonly registrationEnabled: boolean
  /** Shown before the first submit, e.g. "session ended" or "cannot reach the server". */
  readonly notice: ErrorCode | null
  readonly onSignedIn: (user: AuthUser) => void
  /** Query of the current address ("?next=…"), kept on the link to the register page. */
  readonly linkQuery?: string
}

export function LoginPage(props: LoginPageProps): ReactElement {
  const { t, client, registrationEnabled, notice, onSignedIn, linkQuery = '' } = props
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const form = useAuthForm(ORDER)

  const onSubmit = (): void => {
    setSubmitted(true)
    const input = { email: trimAsciiSpace(email), password }
    void form.run(checkLogin(input), () => client.login(input), onSignedIn)
  }

  const shared = { t, formId: FORM_ID, inputRef: form.fieldRef } as const
  return (
    <>
      <PageHeading>{t('login_heading')}</PageHeading>
      <FormAlert
        t={t}
        error={submitted ? form.error : noticeError(notice)}
        alertRef={form.alertRef}
      />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <TextField
          {...shared}
          field="email"
          label={t('email_label')}
          value={email}
          onValue={(value) => {
            setEmail(value)
            form.clearField('email')
          }}
          rule={form.fieldRules.email}
          invalid={form.invalid.has('email')}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
        />
        <PasswordField
          {...shared}
          value={password}
          onValue={(value) => {
            setPassword(value)
            form.clearField('password')
          }}
          rule={form.fieldRules.password}
          invalid={form.invalid.has('password')}
          autoComplete="current-password"
        />
        <button type="submit" className="button-primary" disabled={form.pending}>
          {t(form.pending ? 'login_pending' : 'login_submit')}
        </button>
      </form>
      {registrationEnabled ? (
        <p className="auth-switch">
          {t('login_no_account')}{' '}
          <a href={`${PATHS.register}${linkQuery}`} onClick={followLink}>
            {t('login_register_link')}
          </a>
        </p>
      ) : null}
    </>
  )
}
