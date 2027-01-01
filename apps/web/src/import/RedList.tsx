import type { ReactElement } from 'react'
import type { ListProps } from './ComparedStep.tsx'
import { Part } from './parts.tsx'
import { letterOf } from './read/cells.ts'
import type { RedCell } from './text-work.ts'
import { WindowTable } from './WindowTable.tsx'
import { countText, fileText, leftText } from './words.ts'

/** Cells that are written as they stand in the file and stay red, apart from those nothing is written of (§4a). */
export function RedList(props: ListProps): ReactElement | null {
  const { t, locale, session, state, compared, targets, nameOf } = props
  const { red } = compared
  if (red === 0) return null
  const isAhead = state.phase === 'compared'
  const title = t(isAhead ? 'import_red' : 'import_red_done', { n: countText(red, locale) })
  return (
    <Part title={title}>
      <p className="paste-help">{t('import_red_help')}</p>
      <WindowTable<RedCell>
        {...{ label: title, count: red }}
        version={compared}
        load={(from, most) => session.redCells(from, most)}
        rowKey={({ row, path }) => `${String(row)} ${path}`}
        head={[
          { id: 'row', name: t('import_row') },
          { id: 'column', name: t('import_column') },
          { id: 'next', name: t('import_next') },
          { id: 'why', name: t('import_why') },
        ]}
        cells={({ row, column, path, code, text }) => [
          row,
          `${nameOf(path)}${column > 0 ? ` (${letterOf(column)})` : ''}`,
          <strong key="text">{fileText(text, locale)}</strong>,
          leftText(code, targets.find((one) => one.path === path)?.rule, { t, locale }),
        ]}
      />
    </Part>
  )
}
