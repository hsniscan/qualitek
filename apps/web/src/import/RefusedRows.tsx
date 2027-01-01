import type { ReactElement } from 'react'
import type { ListProps } from './ComparedStep.tsx'
import { Folded, NumberCell, Part } from './parts.tsx'
import { labelText } from '../ui/show.ts'
import { refusedOf, sumsOf, type Refused, type RefusedSum } from './sheet-work.ts'
import { countText, refusedText } from './words.ts'
import { WindowTable } from './WindowTable.tsx'

// Rows nothing is written of: how many for each reason, and the rows themselves folded under it.

interface RefusedLine {
  readonly row: number
  readonly key: readonly string[]
  readonly why: Refused | null
}
type RowsProps = Pick<ListProps, 't' | 'locale' | 'targets'> & {
  readonly title: string
  /** Said once under the reasons. */
  readonly note?: string | null
  readonly count: number
  readonly sums: readonly RefusedSum[]
  readonly version: unknown
  readonly load: (from: number, count: number) => Promise<readonly RefusedLine[]>
}

function RefusedRows(props: RowsProps): ReactElement {
  const { t, locale, targets, title, count, sums, version, load, note } = props
  const whyOf = (one: Refused): string => refusedText(one, targets, { t, locale })
  // Two reasons may have one sentence.
  const said = Map.groupBy(sums, whyOf)
  return (
    <Part title={title}>
      <ul className="import-reasons">
        {[...said].map(([why, all]) => {
          const n = all.reduce((sum, one) => sum + one.count, 0)
          return <li key={why}>{t('import_refused_sum', { n: countText(n, locale), why })}</li>
        })}
      </ul>
      {note == null ? null : <p className="paste-help">{note}</p>}
      <Folded title={t('import_refused_rows')}>
        <WindowTable<RefusedLine>
          {...{ label: title, count, version, load }}
          rowKey={({ row, key }) => `${String(row)} ${key.join('/')}`}
          head={[
            { id: 'row', name: t('import_row') },
            { id: 'number', name: t('import_number') },
            { id: 'why', name: t('import_why') },
          ]}
          cells={({ row, key, why }) => [
            row,
            <NumberCell key="number" parts={key} t={t} />,
            why === null ? '' : whyOf(why),
          ]}
        />
      </Folded>
    </Part>
  )
}

/** Those the comparison found. */
export function RefusedList(props: ListProps): ReactElement | null {
  const { t, locale, targets, session, compared, isFromBefore } = props
  const { count } = compared.groups.refused
  if (count === 0) return null
  // Links of the number nobody can open from a file here: that is the project, and not a right the person lacks.
  const lost = new Set(
    compared.refusals.flatMap(({ fields }) =>
      fields.flatMap(({ path, code }) => (code === 'link_not_found' ? [path] : [])),
    ),
  )
  const names = targets.flatMap(({ path, name, rule }) =>
    isFromBefore && rule.type === 'link' && lost.has(path) ? [labelText(name, locale, path)] : [],
  )
  return (
    <RefusedRows
      {...{ t, locale, targets, count, sums: compared.refusals, version: compared }}
      title={t('import_refused', { n: countText(count, locale) })}
      note={names.length === 0 ? null : t('import_refused_before', { names: names.join(', ') })}
      load={async (from, most) => {
        const rows = await session.list('refused', from, most)
        return rows.map(({ row, key, answer }) => ({ row, key, why: refusedOf(answer) }))
      }}
    />
  )
}

/** Those the server did not take while it was written: somebody was there before, or a value is wrong. */
export function Conflicts(props: ListProps): ReactElement | null {
  const { t, locale, targets, state } = props
  const refused = state.written?.refused ?? []
  const count = refused.length
  if (count === 0) return null
  return (
    <RefusedRows
      {...{ t, locale, targets, count, sums: sumsOf(refused), version: refused }}
      title={t('import_conflicts', { n: countText(count, locale) })}
      load={(from, most) =>
        Promise.resolve(
          refused.slice(from, from + most).map((one) => ({ row: one.row, key: one.key, why: one })),
        )
      }
    />
  )
}
