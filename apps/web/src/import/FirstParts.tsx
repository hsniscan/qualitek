import { useId, type ReactElement } from 'react'
import { PARTY_KINDS } from '../api/contract.ts'
import type { Locale, Translate } from '../messages.ts'
import { PARTY_KIND_KEY } from '../people/labels.ts'
import type { CompanyView } from './company-work.ts'
import type { BeforeView } from './open-work.ts'
import { Part } from './parts.tsx'
import type { ImportSession } from './session.ts'
import { countText, reasonText } from './words.ts'

// What stands first on the page "Programda olmayanlar" (decision 0034 §4): the companies the project does not have, and
// the cells that name several records. What comes under them hangs on both.

interface FirstProps {
  readonly t: Translate
  readonly locale: Locale
  readonly session: ImportSession
  readonly opens: BeforeView
}

export function CompaniesPart(
  props: FirstProps & { readonly companyName: string },
): ReactElement | null {
  const { t, locale, opens, companyName } = props
  const { count, shown, canOpen } = opens.companies
  if (count === 0) return null
  const n = countText(count, locale)
  return (
    <Part title={t('import_opens_n', { name: companyName, n })}>
      <p className={canOpen ? 'paste-help' : 'import-open'}>
        {t(canOpen ? 'import_companies_help' : 'import_companies_no_right')}
      </p>
      {shown.map((one) => (
        <Company key={one.id} {...{ ...props, one, canOpen }} />
      ))}
      {count === shown.length ? null : (
        <p className="paste-help">
          {t('import_companies_more', { n: countText(shown.length, locale) })}
        </p>
      )}
    </Part>
  )
}

function Company({
  t,
  locale,
  session,
  one,
  canOpen,
}: FirstProps & { readonly one: CompanyView; readonly canOpen: boolean }): ReactElement {
  const { id, text, rows, said, similar, code, isOpened } = one
  const value = said === null ? '' : 'same' in said ? said.same : said.kind
  const isAlike = similar.length > 0
  return (
    <div className="import-opens-line">
      <strong className="import-opens-names">{text}</strong>
      <span>{t('import_opens_rows', { n: countText(rows, locale) })}</span>
      {isOpened ? <span>{t('import_company_opened')}</span> : null}
      {canOpen && !isOpened ? (
        <select
          value={value}
          aria-label={t('import_company_say', { name: text })}
          onChange={({ target }) => {
            const chosen = target.value
            const kind = PARTY_KINDS.find((each) => each === chosen)
            const other = chosen === '' ? null : { same: chosen }
            void session.sayCompany(id, kind === undefined ? other : { kind })
          }}
        >
          <option value="">{t(isAlike ? 'import_company_ask' : 'import_company_pick')}</option>
          {similar.map((company) => (
            <option key={company.id} value={company.id}>
              {t('import_opens_same', { number: company.name })}
            </option>
          ))}
          {PARTY_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t('import_company_open', { kind: t(PARTY_KIND_KEY[kind]) })}
            </option>
          ))}
        </select>
      ) : null}
      {code === null ? null : (
        <span className="import-open">{reasonText(code, { t, locale })}</span>
      )}
    </div>
  )
}

export function SplitsPart({
  t,
  locale,
  session,
  opens,
  linkName,
}: FirstProps & { readonly linkName: (path: string) => string }): ReactElement {
  const group = useId()
  return (
    <>
      {opens.splits.map(({ id, path, cells, example, said }) => (
        <fieldset key={id} className="paste-question">
          <legend>
            <strong>
              {t('import_split_ask', {
                ...{ n: countText(cells, locale), name: linkName(path), example },
              })}
            </strong>
          </legend>
          <div className="paste-choices">
            {(['apart', 'whole'] as const).map((one) => (
              <label key={one} className="paste-choice">
                <input
                  type="radio"
                  name={`${group} ${id}`}
                  checked={said === one}
                  onChange={() => {
                    void session.saySplit(id, one)
                  }}
                />
                {t(one === 'apart' ? 'import_split_apart' : 'import_split_whole')}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </>
  )
}
