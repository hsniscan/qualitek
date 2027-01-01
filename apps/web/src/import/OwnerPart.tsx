import { useEffect, useState, type ReactElement } from 'react'
import type { Locale, Translate } from '../messages.ts'
import type { ImportSession } from './session.ts'
import type { OwnerAsked, SharingView } from './owner-work.ts'
import type { AskCompanies } from './OpenStep.tsx'
import { countText } from './words.ts'

/** Whose all of it is, or what the file leaves empty: nothing is suggested (decision 0020 §3). */
export function OwnerQuestion({
  t,
  locale,
  session,
  owner,
  askOwners,
  isPressed,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly session: ImportSession
  readonly owner: OwnerAsked
  readonly askOwners: () => ReturnType<AskCompanies>
  readonly isPressed: boolean
}): ReactElement {
  const [names, setNames] = useState<ReadonlyMap<string, string> | null>(null)
  useEffect(() => {
    let isWanted = true
    void askOwners().then((found) => {
      if (isWanted) setNames(found)
    })
    return () => {
      isWanted = false
    }
  }, [askOwners])
  const { kind, count, chosen, isInNumber } = owner
  const ofAll = isInNumber ? 'import_owner_all' : 'import_company_all'
  const ofEmpty = isInNumber ? 'import_owner_empty' : 'import_company_empty'
  const isOpen = kind === 'all' && chosen === null
  return (
    <div className={isOpen ? 'import-asked is-open' : 'import-asked'}>
      <label>
        <strong>
          {t(kind === 'all' ? ofAll : ofEmpty, {
            n: countText(count, locale),
          })}
        </strong>
        <span className="import-answer">
          <select
            value={chosen ?? ''}
            aria-invalid={isPressed && isOpen}
            onChange={(event) => {
              const id = event.target.value
              const name = names?.get(id)
              void session.setOwner(name === undefined ? null : { id, name })
            }}
          >
            <option value="" disabled={kind === 'all'}>
              {t('import_pick')}
            </option>
            {[...(names ?? [])].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </span>
      </label>
      {names?.size === 0 ? (
        <p className="import-open">{t('import_owner_unread')}</p>
      ) : kind === 'all' ? null : (
        <p className="paste-help">
          {t(isInNumber ? 'import_owner_empty_help' : 'import_required_help')}
        </p>
      )}
    </div>
  )
}

/** Nothing is written before the person has agreed that everybody will see it (decision 0020 §3). */
export function Sharing({
  t,
  locale,
  session,
  sharing: { fresh, moved, isAgreed },
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly session: ImportSession
  readonly sharing: SharingView
}): ReactElement {
  return (
    <div className={isAgreed ? 'import-asked' : 'import-asked is-open'}>
      {fresh === 0 ? null : (
        <p>
          <strong>{t('import_shared_new', { n: countText(fresh, locale) })}</strong>
        </p>
      )}
      {moved === 0 ? null : (
        <p>
          <strong>{t('import_shared_moved', { n: countText(moved, locale) })}</strong>
        </p>
      )}
      <label className="paste-check">
        <input
          type="checkbox"
          checked={isAgreed}
          onChange={(event) => {
            void session.agreeSharing(event.target.checked)
          }}
        />
        <span>{t('import_shared_agree')}</span>
      </label>
    </div>
  )
}
