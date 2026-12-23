import { useState, type ReactElement } from 'react'
import { filledNames, firstLanguage } from './draft.ts'
import { NameFields, nameProblem, useTextRefs, type RoleText } from './NameFields.tsx'
import type { RolePanelProps } from './RolePanel.tsx'

/** Another name for the role. A change of its own: the boxes that were changed wait meanwhile. */
export function RenameForm({ t, user, data, page, role }: RolePanelProps): ReactElement {
  const { roles } = data
  const { locale } = user
  const [text, setText] = useState<RoleText>({
    label: role.label ?? {},
    description: role.description ?? {},
  })
  const [tried, setTried] = useState(false)
  const refs = useTextRefs()
  const problem = nameProblem(text, roles, locale, role.description ?? {})
  const { pending } = page.changes.action
  const send = (): void => {
    setTried(true)
    if (problem !== null) {
      refs[problem.at].current?.focus()
      return
    }
    const { languages } = roles
    const first = firstLanguage(languages, locale)
    page.changes.ask({
      kind: 'change',
      change: {
        kind: 'rename',
        role: role.id,
        label: filledNames(text.label, languages, first),
        description: filledNames(text.description, languages, first),
      },
    })
  }
  return (
    <form
      noValidate
      className="people-form role-rename"
      aria-label={t('roles_rename')}
      onSubmit={(event) => {
        event.preventDefault()
        if (!pending) send()
      }}
    >
      <NameFields
        t={t}
        locale={locale}
        roles={roles}
        text={text}
        problem={tried ? problem : null}
        refs={refs}
        onText={(next) => {
          if (!pending) setText(next)
        }}
      />
      <div className="form-actions">
        <button type="submit" className="button-primary button-link" aria-disabled={pending}>
          {t(pending ? 'roles_save_pending' : 'roles_save')}
        </button>
        <button
          type="button"
          className="button-quiet"
          onClick={() => {
            if (pending) page.changes.cancel()
            else page.rename(false)
          }}
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
