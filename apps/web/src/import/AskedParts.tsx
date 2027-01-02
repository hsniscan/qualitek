import type { ReactElement } from 'react'
import { LineTable, TickAll, type ListProps } from './ComparedStep.tsx'
import { Folded, NumberCell, Part } from './parts.tsx'
import type { ToldPart, ToldView } from './sheet-work.ts'
import { WindowTable } from './WindowTable.tsx'
import { countText, fileText, sideText } from './words.ts'

// What an upload brings that waits for the yes of the main company, for the person to tick (decision 0034 §7).

const NO_NAMES: ReadonlyMap<string, string> = new Map()

/** What the file asks for, what it takes back, and what it leaves as it is. */
export function AskedParts(props: ListProps): ReactElement {
  const { t, locale, session, compared, nameOf } = props
  const n = (count: number): string => countText(count, locale)
  const asked = compared.changes.filter(({ group }) => group === 'approval')
  const sum = (what: 'count' | 'ticked'): number => asked.reduce((all, one) => all + one[what], 0)
  const title = t('import_asked', { n: n(sum('count')) })
  const back = t('import_back_taken', { n: n(compared.withdraws) })
  return (
    <>
      {asked.length === 0 ? null : (
        <Part title={title}>
          <p className="paste-help">{t('import_asked_help')}</p>
          <fieldset className="import-by-column">
            <legend>{t('import_by_column')}</legend>
            {asked.map(({ path, count, ticked }) => (
              <TickAll
                key={path}
                label={t('import_tick_column', { name: nameOf(path), n: n(count) })}
                {...{ count, ticked }}
                onTick={(isTicked) => {
                  void session.tick({ group: 'approval', path }, isTicked)
                }}
                isShown
              />
            ))}
          </fieldset>
          <LineTable
            {...props}
            part="approval"
            count={sum('count')}
            label={title}
            all={
              <TickAll
                label={t('import_tick_all')}
                count={sum('count')}
                ticked={sum('ticked')}
                onTick={(isTicked) => {
                  void session.tick({ group: 'approval' }, isTicked)
                }}
              />
            }
          />
        </Part>
      )}
      {compared.withdraws === 0 ? null : (
        <Part title={back}>
          <p className="paste-help">{t('import_back_taken_help')}</p>
          <LineTable {...props} part="withdraws" count={compared.withdraws} label={back} />
        </Part>
      )}
      <Told {...props} part="stands" count={compared.stands} />
      <Told {...props} part="waits" count={compared.waits} />
    </>
  )
}

function Told(
  props: ListProps & { readonly part: ToldPart; readonly count: number },
): ReactElement | null {
  const { t, locale, session, compared, table, nameOf, part, count } = props
  if (count === 0) return null
  const isStanding = part === 'stands'
  const title = t(isStanding ? 'import_stands' : 'import_waits', { n: countText(count, locale) })
  return (
    <Folded title={title}>
      <WindowTable<ToldView>
        {...{ label: title, count, version: compared }}
        load={(from, most) => session.told(part, from, most)}
        rowKey={({ row, path }) => `${String(row)} ${path}`}
        head={[
          { id: 'row', name: t('import_row') },
          { id: 'number', name: t('import_number') },
          { id: 'column', name: t('import_column') },
          ...(isStanding ? [{ id: 'now', name: t('import_now') }] : []),
          { id: 'next', name: t('import_next') },
        ]}
        cells={({ row, key, path, now, text }) => [
          row,
          <NumberCell key="number" parts={key} t={t} />,
          nameOf(path),
          ...(isStanding ? [sideText(now, path, table, NO_NAMES, { t, locale })] : []),
          <strong key="next">{text === '' ? t('import_empty') : fileText(text, locale)}</strong>,
        ]}
      />
    </Folded>
  )
}
