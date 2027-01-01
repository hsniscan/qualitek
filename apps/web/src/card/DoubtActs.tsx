import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { CardField } from '../api/card-schemas.ts'
import { reasonText } from '../grid/marks/marks.ts'
import type { Doubt } from '../grid/types.ts'
import { createHold, type Hold } from '../ui/hold.ts'
import { labelText } from '../ui/show.ts'
import type { ValuesOnCard } from './card-value.ts'
import type { CardKit } from './kit.ts'
import type { CardHand } from './use-card-hand.ts'

interface DoubtActsProps {
  readonly kit: CardKit
  readonly hand: CardHand
  readonly record: ValuesOnCard
  readonly field: CardField
}

/**
 * Under a doubtful value: that it is right, and where somebody has said so, that it is to be looked at again (decision
 * 0034 §4c). Only for whoever the server says may. One button for a rule: it turns into the other, and keeps the focus.
 */
export function DoubtActs({ kit, hand, record, field }: DoubtActsProps): ReactElement {
  const { t, locale } = kit.context
  const { path } = field
  const isHere = (one: Doubt): boolean => one.path === path && one.mayApprove === true
  const all = [
    ...(record.doubts ?? []).filter(isHere).map((one) => ({ one, isApproved: false })),
    ...(record.approved ?? []).filter(isHere).map((one) => ({ one, isApproved: true })),
  ].toSorted((a, b) => (a.one.rule < b.one.rule ? -1 : 1))
  const held = hand.judgeable
  const why = held === null ? undefined : t(held === 'saving' ? 'mark_saving' : 'mark_unsaved')

  // Under the finger it says the opposite now: the second of two presses was meant for what was there before.
  const is = all.map(({ one, isApproved }) => `${one.rule} ${String(isApproved)}`).join('\n')
  const hold = useRef<Hold | null>(null)
  const [isHeld, setIsHeld] = useState(false)
  useEffect(() => {
    const own = createHold(() => {
      setIsHeld(false)
    })
    hold.current = own
    return own.stop
  }, [])
  const [was, setWas] = useState(is)
  if (was !== is) {
    setWas(is)
    setIsHeld(true)
  }
  useLayoutEffect(() => {
    if (isHeld) hold.current?.begin()
  }, [is, isHeld])

  // A button that had the focus is gone: it goes to the value.
  const hasFocus = useRef(false)
  const { onFocus } = hand
  useLayoutEffect(() => {
    const { activeElement: focused } = document
    if (hasFocus.current && (focused === null || focused === document.body)) onFocus(path)
  }, [is, onFocus, path])

  return (
    <span
      className="doubt-acts"
      onFocus={() => {
        hasFocus.current = true
      }}
      onBlur={() => {
        hasFocus.current = false
      }}
    >
      {all.map(({ one, isApproved }) => {
        const text = t(isApproved ? 'mark_open_again' : 'mark_right')
        const reason = reasonText(one, kit.context)
        const isOff = held !== null || isHeld
        return (
          <button
            key={one.rule}
            type="button"
            className={isApproved ? 'doubt-act is-approved' : 'doubt-act'}
            aria-label={`${text}: ${labelText(field.label, locale, path)}${
              all.length > 1 && reason !== '' ? ` (${reason})` : ''
            }`}
            aria-disabled={isOff}
            title={why}
            onClick={() => {
              if (!isOff && hold.current?.take() !== false) hand.onJudge(one, !isApproved)
            }}
          >
            {text}
            {all.length > 1 && reason !== '' ? ` (${reason})` : ''}
          </button>
        )
      })}
      {all.length > 0 && held === 'unsaved' ? <span className="doubt-held">{why}</span> : null}
    </span>
  )
}
