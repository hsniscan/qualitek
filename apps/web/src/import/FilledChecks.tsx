import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { WorkSetup } from './sheet-work.ts'
import { countText } from './words.ts'

/**
 * How many records of the table are in the ready filters that ask for what only a file fills in, as a result without its
 * report (decision 0034 §5): of the whole table, whatever this file wrote. One that cannot be counted is left out.
 */
export function FilledChecks({
  t,
  locale,
  records,
  projectId,
  setup,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly records: Pick<RecordsClient, 'recordCount'>
  readonly projectId: string
  readonly setup: WorkSetup
}): ReactElement | null {
  const { checks, table } = setup
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map())
  useEffect(() => {
    let isGone = false
    for (const { id } of checks?.saved ?? [])
      void records
        .recordCount(projectId, table.recordType, { view: checks?.view ?? '', saved: id })
        .then((answer) => {
          if (!answer.ok || isGone) return
          setCounts((before) => new Map([...before, [id, answer.data.count]]))
        })
    return () => {
      isGone = true
    }
  }, [records, projectId, table.recordType, checks])
  const known = (checks?.saved ?? []).flatMap(({ id, label }) => {
    const count = counts.get(id)
    return count === undefined || count === 0
      ? []
      : [{ id, count, name: labelText(label, locale, id) }]
  })
  if (known.length === 0) return null
  return (
    <div>
      <p>{t('import_checks')}</p>
      <ul>
        {known.map(({ id, count, name }) => (
          <li key={id}>
            {name}: <strong>{countText(count, locale)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}
