import type { ReactElement } from 'react'
import { TIP_ID, type OpenTipProps } from '../writing.ts'
import { CellPopup } from './CellPopup.tsx'
import { cellWrites } from './cell-writes.ts'
import { ProblemText } from './ProblemText.tsx'
import { useFrame } from './use-frame.ts'
import { WaitsNote } from './WaitsNote.tsx'

const LISTS: ReadonlySet<string> = new Set(['choice', 'boolean', 'link', 'party', 'user'])

/** Under the cell somebody stands on: why it was not saved, and what waits there for a yes. An open list says it in its own box. */
export function CellTip(props: OpenTipProps): ReactElement {
  const { anchor, frame } = useFrame<HTMLSpanElement>()
  const { problemAt } = cellWrites(props.writes)
  const isWrong = problemAt(props.record, props.column) !== null
  const isInList = props.isOpen && (props.isSheet || LISTS.has(props.column.type))
  return (
    <span ref={anchor} hidden>
      {isInList ? null : (
        <CellPopup
          anchor={anchor}
          frame={frame}
          className={isWrong ? 'cell-tip' : 'cell-tip is-asked'}
        >
          <div id={TIP_ID}>
            <ProblemText {...props} />
            <WaitsNote {...props} />
          </div>
        </CellPopup>
      )}
    </span>
  )
}
