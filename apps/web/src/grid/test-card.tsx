import { act, cloneElement, useState, type ReactElement, type ReactNode } from 'react'
import { beforeEach } from 'vitest'
import type { KnownRow, RowCard } from './row-card.ts'
import { click, query } from './test-support.tsx'

// A stand-in for the card beside the table, as the page holds it: it goes with the row, and is no part of the table.

export const opened: string[] = []
export const followed: string[] = []
/** Whether they go on in the card, each time one was opened. */
export const led: boolean[] = []
let last: KnownRow | null = null
let openAt: (record: string | null) => void = () => undefined
/** What the table has told of the record in it. */
export const known = (): KnownRow | null => last

beforeEach(() => {
  opened.length = 0
  followed.length = 0
  led.length = 0
  last = null
})

function Beside({ children }: { readonly children: (card: RowCard) => ReactNode }): ReactElement {
  const [record, setRecord] = useState<string | null>(null)
  const [seen, setSeen] = useState<KnownRow | null>(null)
  const [own] = useState(() => ({
    onOpen: ({ id }: { readonly id: string }, isHistory: boolean, isLed: boolean) => {
      opened.push(isHistory ? `${id} history` : id)
      led.push(isLed)
      setRecord(id)
    },
    onRow: ({ id }: { readonly id: string }, isAgain: boolean) => {
      followed.push(isAgain ? `${id} again` : id)
      setRecord((before) => (before === null ? null : id))
    },
    onKnown: setSeen,
    onShow: () => undefined,
    typeName: () => null,
  }))
  tell(setRecord, seen)
  return (
    <>
      {children({ ...own, record, isLinked: false, isBeside: record !== null })}
      {record === null ? null : (
        <aside>
          <button type="button" id="up" onClick={() => seen?.onUp?.()} />
          <button type="button" id="down" onClick={() => seen?.onDown?.()} />
        </aside>
      )}
    </>
  )
}
const tell = (at: typeof openAt, seen: KnownRow | null): void => {
  openAt = at
  last = seen
}

/** For `openGrid` and `openWoods`. */
export const besides = {
  around: (panel: ReactElement): ReactElement => (
    <Beside>{(card) => cloneElement(panel as ReactElement<{ card: RowCard }>, { card })}</Beside>
  ),
}
export const show = (record: string | null): void => {
  act(() => {
    openAt(record)
  })
}
/** The focus is in the card, as with any button that is pressed. */
export const step = (way: 'up' | 'down'): void => {
  act(() => {
    query(`#${way}`).focus()
  })
  click(query(`#${way}`))
}
