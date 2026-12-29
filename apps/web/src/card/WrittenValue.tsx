import { useRef, type ReactElement, type ReactNode } from 'react'
import { isByFinger } from '../grid/by-finger.ts'
import { columnUse, tooMany } from '../grid/cell-use.ts'
import type { GridColumn } from '../grid/types.ts'
import { pressedBy } from '../grid/use-press.ts'
import { labelText } from '../ui/show.ts'
import { CheckIcon, ClockIcon, PencilIcon } from '../ui/icons.tsx'
import type { CardKit } from './kit.ts'
import type { CardHand } from './use-card-hand.ts'

export interface WrittenValueProps {
  readonly kit: CardKit
  readonly path: string
  /** What stands there, for whoever does not see it. */
  readonly text: string
  /** There is something of its own to press in it: it is changed with the pencil beside it. */
  readonly hasLinks: boolean
  /** Written by this person, and not here: its links say something themselves. */
  readonly apart: GridColumn | null
  readonly children: ReactNode
}

/** A value of the card that is pressed to be changed, where this person writes it on this record; otherwise as it is. */
export function WrittenValue(props: WrittenValueProps): ReactElement {
  const { kit, path, children } = props
  const { hand } = kit
  if (hand === null) return <>{children}</>
  const own = hand.cells.columns.find((one) => one.path === path)
  const { open } = hand
  const isOpen = open?.path === path && own !== undefined
  const { CellEditor, ValueWhy } = hand.cells
  const hint = hand.hint?.path === path ? hand.hint.hint : null
  return (
    <>
      {isOpen ? (
        <span className="record-edit" data-value={path}>
          {/* Its place stays as it was: what is pressed next does not move away. */}
          <span className="record-edit-under" aria-hidden="true">
            {children}
          </span>
          <CellEditor
            writes={hand.cells}
            context={kit.context}
            column={own}
            record={open.row}
            start={open.start}
            onEnd={hand.onEnd}
            onHint={(said) => {
              hand.onHint(path, said)
            }}
          />
        </span>
      ) : (
        <Pressed {...props} {...{ hand, own }} />
      )}
      {hint === 'apart' ? (
        <span role="alert" className="record-why cell-problem">
          {kit.say('not_here_through')}
        </span>
      ) : own === undefined ? null : (
        <ValueWhy
          {...{ context: kit.context, column: own, record: hand.row, hint, isOpen }}
          writes={hand.cells}
          onAnswered={() => {
            hand.onFocus(path)
          }}
        />
      )}
    </>
  )
}

/** As it stands there, with how it is going with what was typed. */
function Pressed(
  props: WrittenValueProps & { readonly hand: CardHand; readonly own: GridColumn | undefined },
): ReactElement {
  const { kit, path, hasLinks, apart, hand, own } = props
  /** Of the press the click belongs to; null: it comes from a program that reads the page aloud. */
  const by = useRef<ReturnType<typeof pressedBy> | 'key' | null>(null)
  const column = own ?? apart
  const look = hand.lookOf(path)
  const isRefused = look?.text !== undefined
  // A text that was not saved stands there instead of the value.
  const children = isRefused ? (
    <span className="record-refused">{look.text === '' ? '–' : look.text}</span>
  ) : (
    props.children
  )
  const use = column === null ? 'locked' : columnUse(hand.row, column)
  const isApart = use === 'apart'
  const sign = <Sign {...{ kit }} look={look?.look} isSaved={hand.saved.has(path)} />
  if (column === null || (use !== 'open' && use !== 'in_record' && !isApart))
    return (
      <span className="record-value">
        {children}
        {sign}
      </span>
    )
  const name = labelText(column.name, kit.context.locale, path)
  const count = tooMany(hand.row, column)
  // Nobody listens to a thousand numbers.
  const text = count === null ? props.text : kit.say('linked_count', { n: String(count) })
  const said = kit.say('change_value', { name, value: isRefused ? (look.text ?? '') : text })
  const isPencil = hasLinks && !isRefused
  const button = (
    <button
      type="button"
      className={isPencil ? 'record-change is-pencil' : 'record-change'}
      // Tab goes to those that open.
      data-value={isApart ? undefined : path}
      aria-label={said}
      onPointerDown={(event) => {
        by.current = pressedBy(event)
      }}
      onKeyDown={() => {
        by.current = 'key'
      }}
      onClick={() => {
        const isFinger = by.current === null ? isByFinger() : by.current === 'touch'
        by.current = null
        if (isApart) hand.onHint(path, 'apart')
        else hand.onOpen(path, isFinger)
      }}
    >
      {isPencil ? null : <span>{children}</span>}
      <PencilIcon />
    </button>
  )
  return (
    <span className="record-value">
      {isPencil ? children : null}
      {button}
      {sign}
    </span>
  )
}

/** For the eye: what is told to the others stands once on the card (CardPanel.tsx), or under the table. */
function Sign({
  kit,
  look,
  isSaved,
}: {
  readonly kit: CardKit
  readonly look: string | undefined
  readonly isSaved: boolean
}): ReactElement | null {
  if (look === 'saving') return <span className="record-sign is-saving" aria-hidden="true" />
  if (look !== 'waiting' && !isSaved) return null
  const isWaiting = look === 'waiting'
  return (
    <span className={isWaiting ? 'record-sign is-waiting' : 'record-sign'} aria-hidden="true">
      {isWaiting ? <ClockIcon /> : <CheckIcon />}
      <span>{kit.say(isWaiting ? 'waits' : 'saved')}</span>
    </span>
  )
}
