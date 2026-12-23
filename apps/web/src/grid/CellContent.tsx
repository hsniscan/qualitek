import type { ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import type { CellView } from './cell-value.ts'

/** What stands in a cell. Empty and closed never look alike (decision 0021, section 4). */
export function CellContent({
  t,
  view,
}: {
  readonly t: Translate
  readonly view: CellView
}): ReactElement | string | null {
  if (view.kind === 'empty') {
    return view.says === undefined ? null : <span className="muted">{view.says}</span>
  }
  if (view.kind === 'closed') {
    return (
      <span className="grid-closed">
        <span aria-hidden="true">{t('grid_closed')}</span>
        <span className="visually-hidden">{t('grid_closed_long')}</span>
      </span>
    )
  }
  if (view.tone !== undefined) {
    const name = `tag tag-${view.tone}`
    return <span className={name}>{view.text}</span>
  }
  if (view.more !== true) return view.text
  return (
    <>
      {view.text} <span className="muted">{t('grid_more_closed')}</span>
    </>
  )
}
