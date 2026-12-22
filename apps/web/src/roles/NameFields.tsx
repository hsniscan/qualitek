import { useId, type ReactElement, type RefObject } from 'react'
import type { ProjectRoles } from '../api/roles-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { firstLanguage, type Names } from './draft.ts'

// Name and description of a role in every language of the project. One is asked for; the others wait
// behind a heading, for they are filled in by themselves.

export interface RoleText {
  readonly label: Names
  readonly description: Names
}

const codePoints = (text: string): number => Array.from(text.trim()).length

export interface NameProblem {
  readonly key: MessageKey
  /** The limit it is over. */
  readonly n: number
}

/** Light checks for instant feedback; the server is the authority. */
export function nameProblem(
  { label, description }: RoleText,
  { limits, languages }: Pick<ProjectRoles, 'limits' | 'languages'>,
  locale: Locale,
): NameProblem | null {
  if ((label[firstLanguage(languages, locale)] ?? '').trim() === '') {
    return { key: 'roles_name_required', n: 0 }
  }
  if (Object.values(label).some((text) => codePoints(text) > limits.label)) {
    return { key: 'roles_name_too_long', n: limits.label }
  }
  return Object.values(description).some((text) => codePoints(text) > limits.description)
    ? { key: 'roles_description_too_long', n: limits.description }
    : null
}

/** A language by its name in the reader's own ("İngilizce"). */
const languageName = (language: string, locale: Locale): string =>
  new Intl.DisplayNames([locale], { type: 'language' }).of(language) ?? language

export interface NameFieldsProps {
  readonly t: Translate
  readonly locale: Locale
  readonly roles: ProjectRoles
  readonly text: RoleText
  /** What is wrong, once somebody tried to go on. */
  readonly problem: NameProblem | null
  readonly inputRef: RefObject<HTMLInputElement | null>
  readonly onText: (text: RoleText) => void
}

export function NameFields(props: NameFieldsProps): ReactElement {
  const { t, locale, roles, text, problem, inputRef, onText } = props
  const id = useId()
  const first = firstLanguage(roles.languages, locale)
  const others = roles.languages.filter((language) => language !== first)
  const field = (part: keyof RoleText, language: string, label: string): TextLineProps => ({
    id: `${id}-${part}-${language}`,
    label,
    language,
    value: text[part][language] ?? '',
    onValue: (value) => {
      onText({ ...text, [part]: { ...text[part], [language]: value } })
    },
  })
  return (
    <>
      <TextLine
        {...field('label', first, t('roles_name_label'))}
        error={problem === null ? null : t(problem.key, { n: problem.n })}
        inputRef={inputRef}
      />
      <TextLine {...field('description', first, t('roles_description_label'))} />
      {others.length === 0 ? null : (
        <details className="other-roles role-languages">
          <summary>{t('roles_languages_more')}</summary>
          {others.map((language) => {
            const name = { language: languageName(language, locale) }
            return (
              <div key={language}>
                <TextLine
                  {...field('label', language, t('roles_name_label_in', name))}
                  hint={t('roles_name_other_hint')}
                />
                <TextLine
                  {...field('description', language, t('roles_description_label_in', name))}
                />
              </div>
            )
          })}
        </details>
      )}
    </>
  )
}

interface TextLineProps {
  readonly id: string
  readonly label: string
  readonly language: string
  readonly value: string
  readonly onValue: (value: string) => void
  readonly hint?: string
  readonly error?: string | null
  /** Of the field that is asked for: it is where somebody starts to type. */
  readonly inputRef?: RefObject<HTMLInputElement | null>
}

function TextLine(props: TextLineProps): ReactElement {
  const { id, label, language, value, onValue, hint, error = null, inputRef } = props
  const [errorId, hintId] = [`${id}-error`, `${id}-hint`]
  const about = error === null ? (hint === undefined ? undefined : hintId) : errorId
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-row">
        <input
          ref={inputRef}
          id={id}
          type="text"
          lang={language}
          autoComplete="off"
          autoFocus={inputRef !== undefined}
          value={value}
          aria-invalid={error !== null}
          aria-describedby={about}
          onChange={(event) => {
            onValue(event.target.value)
          }}
        />
      </div>
      {error === null ? null : (
        <p id={errorId} className="field-error">
          {error}
        </p>
      )}
      {hint === undefined ? null : (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
    </div>
  )
}
