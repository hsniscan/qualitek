import type { ReactElement, ReactNode, RefObject } from 'react'
import { TIP_ID, type CellEditorProps } from '../writing.ts'
import { MarkNote } from '../marks/Mark.tsx'
import { CellPopup } from './CellPopup.tsx'
import { cellWrites } from './cell-writes.ts'
import { EditSheet } from './EditSheet.tsx'
import { ProblemText } from './ProblemText.tsx'
import type { CellEdit } from './use-cell-edit.ts'
import { WaitsNote } from './WaitsNote.tsx'

export interface EditPlaceProps {
  readonly of: CellEditorProps
  readonly edit: CellEdit
  /** The box. */
  readonly children: ReactNode
  /** What can be chosen, where there is anything to choose from. */
  readonly list?: {
    readonly body: ReactNode
    /** How it is done with the keys, and with a finger. */
    readonly how: readonly [keys: string, touch: string]
    readonly anchor: RefObject<HTMLElement | null>
    readonly frame: HTMLElement | null
  }
}

/** Where an open cell is drawn: in its place in the table, with its list under it, or in a sheet. */
export function EditPlace({ of, edit, children, list }: EditPlaceProps): ReactElement {
  const { context, column, record, writes, start } = of
  const isWrong = cellWrites(writes).problemAt(record, column) !== null && !edit.isTouched
  const isSheet = start.isSheet === true
  const problem = isWrong ? (
    <ProblemText
      {...{ writes, context, column, record, isSheet }}
      isOnPage={start.ofRow !== undefined}
      isInCard={start.isInCard === true}
    />
  ) : edit.isTouched ? null : (
    <MarkNote {...{ context, column }} row={cellWrites(writes).over(record)?.row ?? record} />
  )
  if (isSheet) {
    return (
      <EditSheet
        {...{ context, column, record, writes, edit, start }}
        problem={
          <>
            {problem === null ? null : (
              <div id={TIP_ID} className="edit-sheet-problem">
                {problem}
              </div>
            )}
            {edit.isTouched ? null : (
              <WaitsNote
                {...{ writes, context, column, record }}
                onLeave={() => {
                  edit.end(null)
                }}
              />
            )}
          </>
        }
        list={list?.body ?? null}
        how={list?.how[1] ?? null}
      >
        {children}
      </EditSheet>
    )
  }
  return (
    <>
      {children}
      {list === undefined ? null : (
        <CellPopup anchor={list.anchor} frame={list.frame} className="cell-list">
          {list.body}
          <div className="cell-list-foot">
            {problem}
            <p>{list.how[0]}</p>
          </div>
        </CellPopup>
      )}
    </>
  )
}
