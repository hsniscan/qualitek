import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../test/dialog-double.ts'
import { ConfirmDialog } from './ConfirmDialog.tsx'
import { createHold, HOLD_MS, useHold } from './hold.ts'

// A button that has just come takes no press for a moment, and each press makes that longer (decision 0023, NK-3 §1).

globalThis.IS_REACT_ACT_ENVIRONMENT = true
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('holding', () => {
  it('takes a press only when nobody has pressed for that long', () => {
    let ended = 0
    const hold = createHold(() => (ended += 1))
    expect(hold.take()).toBe(true)
    hold.begin()
    vi.advanceTimersByTime(HOLD_MS - 1)
    expect(hold.take()).toBe(false)
    vi.advanceTimersByTime(HOLD_MS - 1)
    expect([hold.take(), ended]).toEqual([false, 0])
    vi.advanceTimersByTime(HOLD_MS)
    expect([ended, hold.take()]).toEqual([1, true])
  })
})

describe('a question that is held', () => {
  const said: string[] = []
  function Question(): ReactElement {
    return (
      <ConfirmDialog
        {...{ title: 'Silinsin mi?', confirmLabel: 'Evet', cancelLabel: 'Hayır', pending: false }}
        held={useHold()}
        onConfirm={() => said.push('yes')}
        onCancel={() => said.push('no')}
      >
        <p>Bir kez.</p>
      </ConfirmDialog>
    )
  }
  const open = (element: ReactElement): (() => void) => {
    said.length = 0
    const place = document.body.appendChild(document.createElement('div'))
    const root = createRoot(place)
    act(() => {
      root.render(element)
    })
    return () => {
      act(() => {
        root.unmount()
      })
      place.remove()
    }
  }
  const button = (name: string): HTMLButtonElement => {
    const all = [...document.querySelectorAll('button')]
    const found = all.find((one) => one.textContent === name)
    if (found === undefined) throw new Error(`no ${name}`)
    return found
  }
  const pass = (ms: number): void => {
    act(() => {
      vi.advanceTimersByTime(ms)
    })
  }

  it('is answered by neither button until then, looks so, and Escape closes it at once', () => {
    const close = open(<Question />)
    expect(document.activeElement).toBe(button('Hayır'))
    button('Evet').click()
    pass(HOLD_MS - 1)
    button('Hayır').click()
    pass(HOLD_MS - 1)
    expect(said).toEqual([])
    expect(button('Evet').getAttribute('aria-disabled')).toBe('true')
    document.querySelector('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(said).toEqual(['no'])
    pass(1)
    expect(button('Evet').getAttribute('aria-disabled')).toBe('false')
    button('Evet').click()
    expect(said).toEqual(['no', 'yes'])
    close()
  })

  it('takes a key that is held down as one press', () => {
    const close = open(<Question />)
    const down = (repeat: boolean): boolean =>
      button('Evet').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }),
      )
    expect([down(false), down(true)]).toEqual([true, false])
    close()
  })

  it('that the browser has closed while it cannot be left is there again', () => {
    const props = { title: 'Siliniyor', confirmLabel: 'Siliniyor', cancelLabel: 'Hayır' }
    const place = document.body.appendChild(document.createElement('div'))
    const root = createRoot(place)
    const draw = (text: string): void => {
      act(() => {
        root.render(
          <ConfirmDialog {...props} pending onConfirm={vi.fn()} onCancel={vi.fn()}>
            {text}
          </ConfirmDialog>,
        )
      })
    }
    draw('bir')
    document.querySelector('dialog')?.close()
    draw('iki')
    expect(document.querySelector('dialog')?.open).toBe(true)
    act(() => {
      root.unmount()
    })
    place.remove()
  })
})
