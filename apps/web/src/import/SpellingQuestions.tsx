import type { ReactElement } from 'react'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { ImportSession } from './session.ts'
import { newSpellings, type SpellingsView } from './spelling-work.ts'
import { countText } from './words.ts'

const OPEN = ''
const STAYS = '-'

/** More than these are folded at first. */
const SHOWN = 10

/** In the comparison: as what each of these texts is read, whether it was said now or in an earlier upload. */
export function SpellingsUsed({
  t,
  locale,
  nameOf,
  spellings,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly nameOf: (path: string) => string
  readonly spellings: SpellingsView
}): ReactElement | null {
  const count = spellings.lists.reduce((sum, { asked }) => sum + asked.length, 0)
  if (count === 0) return null
  return (
    <details className="import-more" open={count <= SHOWN}>
      <summary>{t('import_spelling_used')}</summary>
      <ul className="import-seen">
        {spellings.lists.flatMap(({ paths, options, asked }) =>
          asked.map(({ id, text, cells, said }) => {
            const option = options.find((one) => one.id === said?.to)
            const n = countText(cells, locale)
            return (
              <li key={id}>
                <strong>
                  {option === undefined
                    ? t('import_spelling_left', { text, n })
                    : t('import_spelling_is', {
                        ...{ text, n, option: labelText(option.label, locale, option.id) },
                      })}
                </strong>{' '}
                {paths.map(nameOf).join('; ')}
              </li>
            )
          }),
        )}
      </ul>
    </details>
  )
}

/** Texts that are no option of their list: which one each means, or that it stays as it is (decision 0034 §6). */
export function SpellingQuestions({
  t,
  locale,
  session,
  nameOf,
  isPressed,
  isBrief,
  spellings,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly session: Pick<ImportSession, 'saySpelling'>
  readonly nameOf: (path: string) => string
  /** Somebody wanted to go on: what is open is marked. */
  readonly isPressed: boolean
  /** Of a file that is known: only what was not answered before. */
  readonly isBrief: boolean
  readonly spellings: SpellingsView
}): ReactElement | null {
  const news = new Set(newSpellings(spellings))
  const lists = spellings.lists.flatMap((list) => {
    const asked = isBrief ? list.asked.filter((one) => news.has(one)) : list.asked
    return asked.length === 0 ? [] : [{ ...list, asked }]
  })
  const { misfits } = spellings
  if (lists.length + misfits.length === 0) return null
  return (
    <section className="import-questions">
      {misfits.map(({ path, texts }) => (
        <p key={path} className="paste-warn" tabIndex={-1}>
          {t('import_spelling_misfit', { name: nameOf(path), n: countText(texts, locale) })}
        </p>
      ))}
      {lists.length === 0 ? null : <p>{t('import_spelling_help')}</p>}
      {lists.map(({ paths, options, asked }) => {
        const names = paths.map(nameOf).join('; ')
        return (
          <section key={paths.join(' ')} className="import-asked">
            <p>{t('import_spelling_title', { names })}</p>
            <table className="paste-mapping import-mapping" aria-label={names}>
              <thead>
                <tr>
                  <th scope="col">{t('import_spelling_text')}</th>
                  <th scope="col">{t('import_spelling_cells')}</th>
                  <th scope="col">{t('import_spelling_option')}</th>
                </tr>
              </thead>
              <tbody>
                {asked.map(({ id, text, cells, said }) => (
                  <tr key={id}>
                    <th scope="row">{text}</th>
                    <td>{countText(cells, locale)}</td>
                    <td>
                      <select
                        aria-label={t('import_spelling_which', { text })}
                        aria-invalid={isPressed && said === null}
                        value={said === null ? OPEN : (said.to ?? STAYS)}
                        onChange={(event) => {
                          const { value } = event.target
                          void session.saySpelling(id, value === STAYS ? null : value)
                        }}
                      >
                        <option value={OPEN} disabled>
                          {t('import_pick')}
                        </option>
                        {options.map((one) => (
                          <option key={one.id} value={one.id}>
                            {labelText(one.label, locale, one.id)}
                          </option>
                        ))}
                        <option value={STAYS}>{t('import_spelling_stays')}</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )
      })}
    </section>
  )
}
