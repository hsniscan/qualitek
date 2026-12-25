import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AFTER_BOX_MS, useQuiet, type Quiet } from './use-quiet.ts'

// Buttons that have just come to lie where something else was pressed.

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it('a longer quiet that begins in a shorter one is not ended by that', () => {
  let quiet: Quiet | null = null
  const Buttons = (): null => {
    quiet = useQuiet()
    return null
  }
  const now = (): readonly unknown[] => [quiet?.isNow(), quiet?.isOn]
  const pass = (ms: number): void => {
    act(() => {
      vi.advanceTimersByTime(ms)
    })
  }
  const root = createRoot(document.createElement('div'))
  act(() => {
    root.render(<Buttons />)
  })
  pass(700)
  expect(now()).toEqual([false, false])
  act(() => quiet?.begin(AFTER_BOX_MS))
  pass(300)
  // Another row is there now.
  act(() => quiet?.begin())
  pass(500)
  expect(now()).toEqual([true, true])
  pass(200)
  expect(now()).toEqual([false, false])
  act(() => {
    root.unmount()
  })
})
