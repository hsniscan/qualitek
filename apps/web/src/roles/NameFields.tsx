import { useId, useMemo, useRef, type ReactElement, type RefObject } from 'react'
import type { ProjectRoles } from '../api/roles-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { firstLanguage, type Names } from './draft.ts'
import { languageName } from './names.ts'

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
  readonly at: keyof RoleText
}

/** Somebody wrote a description in another language alone: nobody else would find out what is missing. */
const isElsewhere = (description: Names, before: Names, first: string): boolean =>
  (description[first] ?? '').trim() === '' &&
  Object.entries(description).some(
    ([language, text]) => text.trim() !== '' && text !== (before[language] ?? ''),
  )

/** Light checks for instant feedback; the server is the authority. `before`: the description it has. */
export function nameProblem(
  { label, description }: RoleText,
  { limits, languages }: Pick<ProjectRoles, 'limits' | 'languages'>,
  locale: Locale,
  before: Names = {},
): NameProblem | null {
  const first = firstLanguage(languages, locale)
  if ((label[first] ?? '').trim() === '') {
    return { key: 'roles_name_required', n: 0, at: 'label' }
  }
  if (Object.values(label).some((text) => codePoints(text) > limits.label)) {
    return { key: 'roles_name_too_long', n: limits.label, at: 'label' }
  }
  if (Object.values(description).some((text) => codePoints(text) > limits.description)) {
    return { key: 'roles_description_too_long', n: limits.description, at: 'description' }
  }
  return isElsewhere(description, before, first)
    ? { key: 'roles_description_first', n: 0, at: 'description' }
    : null
}

/** The two fields that are asked for first: where somebody is sent when one of them is wrong. */
export type TextRefs = Readonly<Record<keyof RoleText, RefObject<HTMLInputElement | null>>>

export function useTextRefs(): TextRefs {
  const label = useRef<HTMLInputElement>(null)
  const description = useRef<HTMLInputElement>(null)
  return useMemo(() => ({ label, description }), [])
}

export interface NameFieldsProps {
  readonly t: Translate
  readonly locale: Locale
  readonly roles: ProjectRoles
  readonly text: RoleText
  /** What is wrong, once somebody tried to go on. */
  readonly problem: NameProblem | null
  readonly refs: TextRefs
  readonly onText: (text: RoleText) => void
}

export function NameFields(props: NameFieldsProps): ReactElement {
  const { t, locale, roles, text, problem, refs, onText } = props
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
  const errorAt = (part: keyof RoleText): string | null =>
    problem?.at === part ? t(problem.key, { n: problem.n }) : null
  return (
    <>
      <TextLine
        {...field('label', first, t('roles_name_label'))}
        error={errorAt('label')}
        inputRef={refs.label}
        autoFocus
      />
      <TextLine
        {...field('description', first, t('roles_description_label'))}
        error={errorAt('description')}
        inputRef={refs.description}
      />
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
  /** Where somebody starts to type. */
  readonly autoFocus?: boolean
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
          autoFocus={props.autoFocus}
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
