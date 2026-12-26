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

it('only a question that deletes a record has the red button', () => {
  const place = document.body.appendChild(document.createElement('div'))
  const root = createRoot(place)
  const isRed = (isDeleting?: true): boolean | undefined => {
    act(() => {
      root.render(
        <ConfirmDialog
          {...{ title: 'T', confirmLabel: 'Evet', cancelLabel: 'Hayır', pending: false }}
          {...(isDeleting === true && { isDeleting })}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        >
          <p>?</p>
        </ConfirmDialog>,
      )
    })
    expect(place.querySelectorAll('.button-secondary.button-danger')).toHaveLength(0)
    return place.querySelector('.button-primary')?.classList.contains('button-danger')
  }
  expect([isRed(), isRed(true)]).toEqual([false, true])
  act(() => {
    root.unmount()
  })
  place.remove()
})

describe('a question that is held', () => {
  const said: string[] = []
  function Question({ isCancelHeld = false }: { readonly isCancelHeld?: boolean }): ReactElement {
    return (
      <ConfirmDialog
        {...{ title: 'Silinsin mi?', confirmLabel: 'Evet', cancelLabel: 'Hayır', pending: false }}
        {...{ isCancelHeld }}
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

  const isGrey = (name: string): boolean => button(name).getAttribute('aria-disabled') === 'true'

  it('is not confirmed until then, however often they press, and looks so', () => {
    const close = open(<Question />)
    expect(document.activeElement).toBe(button('Hayır'))
    button('Evet').click()
    pass(HOLD_MS - 1)
    button('Evet').click()
    pass(HOLD_MS - 1)
    expect([said, isGrey('Evet')]).toEqual([[], true])
    pass(1)
    expect(isGrey('Evet')).toBe(false)
    button('Evet').click()
    expect(said).toEqual(['yes'])
    close()
  })

  it('can be left at once, with its other button and with Escape', () => {
    const close = open(<Question />)
    expect(isGrey('Hayır')).toBe(false)
    button('Hayır').click()
    document.querySelector('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(said).toEqual(['no', 'no'])
    close()
  })

  it('where that button is new as well it waits too, but no press on it makes that longer', () => {
    const close = open(<Question isCancelHeld />)
    for (let ms = 0; ms < HOLD_MS; ms += 200) {
      button('Hayır').click()
      expect([said, isGrey('Hayır')]).toEqual([[], true])
      pass(200)
    }
    button('Hayır').click()
    expect(said).toEqual(['no'])
    close()
  })

  it('takes a key that is held down as one press', () => {
    const close = open(<Question />)
    for (const key of ['Enter', ' ']) {
      const down = (repeat: boolean): boolean =>
        button('Evet').dispatchEvent(
          new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }),
        )
      expect([down(false), down(true)]).toEqual([true, false])
    }
    close()
  })

  it('that the browser has closed, and that is not let go, is there again at once', () => {
    const props = { title: 'Siliniyor', confirmLabel: 'Siliniyor', cancelLabel: 'Hayır' }
    const onCancel = vi.fn()
    const close = open(
      <ConfirmDialog {...{ ...props, onCancel }} pending onConfirm={vi.fn()}>
        Bir kez.
      </ConfirmDialog>,
    )
    const dialog = document.querySelector('dialog')
    // Each time, as with one Escape after the other in Chrome; whoever asks is told, and draws nothing anew by it.
    for (const times of [1, 2]) {
      act(() => {
        dialog?.close()
        dialog?.dispatchEvent(new Event('close'))
      })
      expect([dialog?.open, onCancel.mock.calls.length]).toEqual([true, times])
    }
    expect(document.activeElement).toBe(button('Hayır'))
    close()
  })
})
