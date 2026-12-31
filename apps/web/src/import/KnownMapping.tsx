import type { ReactElement } from 'react'
import type { Locale, Translate } from '../messages.ts'
import { formatMoment } from '../ui/show.ts'
import { browserTimeZone } from '../projects/TimeZoneField.tsx'
import type { ImportSession, ImportState } from './session.ts'

/** Which mapping of an earlier upload this file goes by, over the columns and over the comparison (decision 0034 §6). */
export function KnownMapping({
  t,
  locale,
  session,
  state: { mapping, isMappingLost },
  onEdit,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly session: Pick<ImportSession, 'useMapping'>
  readonly state: Pick<ImportState, 'mapping' | 'isMappingLost'>
  /** Not there: the whole mapping is on the page. */
  readonly onEdit: (() => void) | undefined
}): ReactElement | null {
  const known = mapping?.known ?? null
  if (known === null && !isMappingLost) return null
  return (
    <>
      {known === null || known.kind === 'several' ? null : (
        <p className="import-known">
          <span>{t('import_known', { name: known.name })}</span>
          {onEdit === undefined ? null : (
            <button type="button" className="button-secondary" onClick={onEdit}>
              {t('import_known_edit')}
            </button>
          )}
        </p>
      )}
      {known?.kind !== 'several' ? null : (
        <section className="import-asked">
          <p>{t('import_known_several')}</p>
          <div className="import-sheets">
            {known.among.map(({ id, name, usedAt }) => (
              <button
                key={id}
                type="button"
                className="button-secondary"
                onClick={() => {
                  void session.useMapping(id)
                }}
              >
                {t('import_known_one', {
                  name,
                  date: formatMoment(usedAt, locale, browserTimeZone()),
                })}
              </button>
            ))}
            <button
              type="button"
              className="button-secondary"
              onClick={() => {
                void session.useMapping(null)
              }}
            >
              {t('import_known_none')}
            </button>
          </div>
        </section>
      )}
      {isMappingLost ? <p className="paste-warn">{t('import_mapping_lost')}</p> : null}
    </>
  )
}
