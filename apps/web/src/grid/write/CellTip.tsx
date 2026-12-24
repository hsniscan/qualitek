import type { ReactElement } from 'react'
import { TIP_ID, type OpenTipProps } from '../writing.ts'
import { CellPopup } from './CellPopup.tsx'
import { ProblemText } from './ProblemText.tsx'
import { useFrame } from './use-frame.ts'

const LISTS: ReadonlySet<string> = new Set(['choice', 'boolean', 'link', 'party', 'user'])

/** Under the cell somebody stands on: why it was not saved. An open list says it in its own box. */
export function CellTip(props: OpenTipProps): ReactElement {
  const { anchor, frame } = useFrame<HTMLSpanElement>()
  const isInList = props.isOpen && (props.isSheet || LISTS.has(props.column.type))
  return (
    <span ref={anchor} hidden>
      {isInList ? null : (
        <CellPopup anchor={anchor} frame={frame} className="cell-tip">
          <div id={TIP_ID}>
            <ProblemText {...props} />
          </div>
        </CellPopup>
      )}
    </span>
  )
}
