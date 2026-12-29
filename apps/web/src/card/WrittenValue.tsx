import type { ReactElement, ReactNode } from 'react'
import { labelText } from '../ui/show.ts'
import { PencilIcon } from '../ui/icons.tsx'
import type { CardKit } from './kit.ts'

export interface WrittenValueProps {
  readonly kit: CardKit
  readonly path: string
  /** What stands there, for whoever does not see it. */
  readonly text: string
  /** There is something of its own to press in it: it is changed with the pencil beside it. */
  readonly hasLinks: boolean
  readonly children: ReactNode
}

/** A value of the card that is pressed to be changed, where this person writes it on this record; otherwise as it is. */
export function WrittenValue(props: WrittenValueProps): ReactElement {
  const { kit, path, text, hasLinks, children } = props
  const { hand } = kit
  const column = hand?.columnOf(path) ?? null
  if (hand === null) return <>{children}</>
  if (hand.open?.path === path) {
    const { CellEditor } = hand.cells
    const own = hand.cells.columns.find((one) => one.path === path)
    if (own !== undefined)
      return (
        <span className="record-edit" data-value={path}>
          {/* Its place stays as it was: what is pressed next does not move away. */}
          <span className="record-edit-under" aria-hidden="true">
            {children}
          </span>
          <CellEditor
            writes={hand.cells}
            context={kit.context}
            column={own}
            record={hand.open.row}
            start={hand.open.start}
            onEnd={hand.onEnd}
            onHint={() => undefined}
          />
        </span>
      )
  }
  if (column === null) return <>{children}</>
  const name = labelText(column.name, kit.context.locale, path)
  const onClick = (): void => {
    hand.onOpen(path)
  }
  const said = kit.say('change_value', { name, value: text })
  return hasLinks ? (
    <span className="record-linked">
      <span>{children}</span>
      <button
        type="button"
        className="record-change is-pencil"
        data-value={path}
        aria-label={said}
        onClick={onClick}
      >
        <PencilIcon />
      </button>
    </span>
  ) : (
    <button
      type="button"
      className="record-change"
      data-value={path}
      aria-label={said}
      onClick={onClick}
    >
      <span>{children}</span>
      <PencilIcon />
    </button>
  )
}
