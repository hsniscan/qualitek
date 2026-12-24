import type { ReactElement } from 'react'
import { cellView, type CellContext } from '../../cell-value.ts'
import type { GridColumn } from '../../types.ts'
import type { CellOption, CellOptions } from '../cell-names.ts'
import { cellsText } from '../messages-cells.ts'

export interface OptionLineProps {
  readonly context: CellContext
  readonly option: CellOption
  readonly describe: CellOptions['describe']
}

/** A record in the list of a cell: its number, and what tells it apart from the others. */
export function OptionLine({ context, option, describe }: OptionLineProps): ReactElement {
  const { columns = [], lists = {} } = describe ?? {}
  const { id, label, values = {}, shares } = option
  const row = { id, version: 0, key: label, closed: [], values }
  const views = columns.map(({ path, label: name, type, unit, list }) => {
    const column: GridColumn = { path, label: name, name, type, unit, list }
    return { path, view: cellView(row, column, { ...context, lists }) }
  })
  const said = views.flatMap(({ path, view }) => (view.kind === 'value' ? [{ path, ...view }] : []))
  const tags = said.filter(({ tone }) => tone !== undefined)
  const lookOf = ({ tone = 'neutral' }: (typeof said)[number]): string => `tag tag-${tone}`
  const texts = said.filter(({ tone }) => tone === undefined)
  return (
    <>
      <b>{label}</b>
      {texts.length === 0 ? null : (
        <span className="option-about">
          {texts.map(({ path, text }) => (
            <span key={path}>{text}</span>
          ))}
        </span>
      )}
      {tags.length === 0 && shares !== true ? null : (
        <span className="option-tags">
          {shares === true ? (
            <span className="tag tag-pending">{cellsText(context.locale, 'shares_note')}</span>
          ) : null}
          {tags.map((one) => (
            <span key={one.path} className={lookOf(one)}>
              {one.text}
            </span>
          ))}
        </span>
      )}
    </>
  )
}
