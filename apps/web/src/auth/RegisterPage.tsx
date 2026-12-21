import { useState, type ReactElement } from 'react'
import type { AuthClient, AuthUser } from '../api/auth-client.ts'
import type { FormField } from '../api/contract.ts'
import type { Locale, Translate } from '../messages.ts'
import { followLink, PATHS } from '../routing/routing.ts'
import { PageHeading } from '../ui/page-heading.tsx'
import { FormAlert } from './FormAlert.tsx'
import { LocaleField } from './LocaleField.tsx'
import { PasswordField, TextField } from './TextField.tsx'
import { useAuthForm } from './use-auth-form.ts'
import { checkRegister, trimAsciiSpace } from './validation.ts'

const ORDER: readonly FormField[] = ['displayName', 'email', 'password', 'locale']
const FORM_ID = 'register'

export interface RegisterPageProps {
  readonly t: Translate
  readonly client: AuthClient
  /** Page language; the account language follows it until the user picks one. */
  readonly locale: Locale
  readonly registrationEnabled: boolean
  readonly onSignedIn: (user: AuthUser) => void
  /** Query of the current address ("?next=…"), kept on the link to the login page. */
  readonly linkQuery?: string
}

function LoginLink({
  t,
  linkQuery,
}: {
  readonly t: Translate
  readonly linkQuery: string
}): ReactElement {
  return (
    <p className="auth-switch">
      {t('register_have_account')}{' '}
      <a href={`${PATHS.login}${linkQuery}`} onClick={followLink}>
        {t('register_login_link')}
      </a>
    </p>
  )
}

export function RegisterPage(props: RegisterPageProps): ReactElement {
  const { t, registrationEnabled, linkQuery = '' } = props
  return (
    <>
      <PageHeading>{t('register_heading')}</PageHeading>
      {registrationEnabled ? <RegisterForm {...props} /> : <p>{t('register_disabled')}</p>}
      <LoginLink t={t} linkQuery={linkQuery} />
    </>
  )
}

function RegisterForm({ t, client, locale, onSignedIn }: RegisterPageProps): ReactElement {
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [chosenLocale, setChosenLocale] = useState<Locale | null>(null)
  const form = useAuthForm(ORDER)
  const accountLocale = chosenLocale ?? locale

  const onSubmit = (): void => {
    const input = { displayName, email: trimAsciiSpace(email), password, locale: accountLocale }
    void form.run(checkRegister(input), () => client.register(input), onSignedIn)
  }

  const shared = { t, formId: FORM_ID, inputRef: form.fieldRef } as const
  const textProps = (field: FormField, set: (value: string) => void) =>
    ({
      ...shared,
      onValue: (value: string) => {
        set(value)
        form.clearField(field)
      },
      rule: form.fieldRules[field],
      invalid: form.invalid.has(field),
    }) as const

  return (
    <>
      <FormAlert t={t} error={form.error} alertRef={form.alertRef} />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <TextField
          {...textProps('displayName', setDisplayName)}
          field="displayName"
          label={t('display_name_label')}
          value={displayName}
          autoComplete="name"
        />
        <TextField
          {...textProps('email', setEmail)}
          field="email"
          label={t('email_label')}
          value={email}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
        />
        <PasswordField
          {...textProps('password', setPassword)}
          value={password}
          hint={t('password_hint')}
          autoComplete="new-password"
        />
        <LocaleField
          {...textProps('locale', () => undefined)}
          value={accountLocale}
          onValue={(value) => {
            setChosenLocale(value)
            form.clearField('locale')
          }}
        />
        <button type="submit" className="button-primary" disabled={form.pending}>
          {t(form.pending ? 'register_pending' : 'register_submit')}
        </button>
      </form>
    </>
  )
}
