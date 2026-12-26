import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { writeTr } from '../grid/write/messages-write.ts'
import { messages } from '../messages.ts'
import { TARIFF, withField } from '../test/form-fixtures.ts'
import {
  box,
  button,
  escape,
  held,
  onClose,
  open,
  question,
  refuse,
  server,
  setupWindow,
  tick,
} from '../test/form-window.tsx'
import { blur, click, describedBy, flush, type } from '../test/harness.tsx'
import { formTr } from './messages-form.ts'
import type { FormDefinition, FormField } from './types.ts'

// What a press, a key or an answer does to the window at the wrong moment.

const host = setupWindow()
const NEXT = formTr.save_next
const status = (): string => host().querySelector('.form-foot [role="status"]')?.textContent ?? ''
const alert = (): string => host().querySelector('.form-foot [role="alert"]')?.textContent ?? ''

function press(target: Element, name: string): void {
  act(() => {
    target.dispatchEvent(new Event(name, { bubbles: true }))
  })
}
function enter(target: Element, repeat: boolean): boolean {
  const init = { key: 'Enter', repeat, bubbles: true, cancelable: true }
  const event = new KeyboardEvent('keydown', init)
  act(() => {
    target.dispatchEvent(event)
  })
  return event.defaultPrevented
}

describe('after "save and add another"', () => {
  it('ignores presses until something is typed, and keeps saying that it was saved', async () => {
    open()
    type(box('KR'), '10')
    await click(button(NEXT))
    await click(button(NEXT))
    await click(button('Kaydet'))
    expect(server.sent).toHaveLength(1)
    expect(status()).toBe(formTr.saved_next)
    expect(host().querySelector('.field-error, [aria-invalid="true"]')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    await click(tick('KT'))
    await click(button('Kaydet'))
    expect(status()).toBe('')
    expect(host().textContent).toContain(formTr.one_needed)
  })

  it('sends the same values again as another record and another request', async () => {
    open()
    for (const name of [NEXT, 'Kaydet']) {
      type(box('KR'), '10')
      await click(button(name))
    }
    const [first, second] = server.sent
    expect(second?.values).toEqual(first?.values)
    expect(second?.id).not.toBe(first?.id)
    expect(second?.requestId).not.toBe(first?.requestId)
  })

  it('goes back to the first field, wherever the keyboard was', async () => {
    open()
    type(box('KR'), '10')
    act(() => {
      box('KR').focus()
    })
    await click(button(NEXT))
    expect(document.activeElement).toBe(tick('KT'))
  })

  it('sends nothing more from a window the page has not taken away yet', async () => {
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    const save = host().querySelector<HTMLButtonElement>('button[type="submit"]')
    if (save) await click(save)
    expect(server.sent).toHaveLength(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

it('does nothing for a key that is held down, wherever the focus has gone', () => {
  open()
  expect(enter(tick('KT'), true)).toBe(true)
  expect(tick('KT').checked).toBe(false)
  expect(enter(button(NEXT), true)).toBe(true)
  expect(enter(box('KR'), true)).toBe(true)
  expect(enter(button(NEXT), false)).toBe(false)
})

it('closed by the browser over its own question, it is there again under that, and not over it', async () => {
  open()
  type(box('KR'), '10')
  const dialog = host().querySelector('dialog')
  const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
  // Pressed again and again, Escape is asked about and not waited for: the question comes, and then the window goes.
  act(() => {
    dialog?.dispatchEvent(new Event('cancel'))
  })
  act(() => {
    dialog?.removeAttribute('open')
    dialog?.dispatchEvent(new Event('close'))
  })
  const shown = showModal.mock.contexts
  showModal.mockRestore()
  expect(dialog?.open).toBe(true)
  // the one that was shown last lies over the others
  expect(shown.at(-1)).toBe(question())
  expect(shown.at(-2)).toBe(dialog)
  await click(button('Yazmaya dön'))
  expect(question()).toBeNull()
  expect(onClose).not.toHaveBeenCalled()
})

describe('closed by the browser itself, and there again', () => {
  const closes = (): void => {
    const dialog = host().querySelector('dialog')
    act(() => {
      dialog?.removeAttribute('open')
      dialog?.dispatchEvent(new Event('close'))
    })
  }

  it.each([
    ['at once', []],
    ['with the question up already', ['cancel']],
    ['twice', ['close']],
  ])('%s: "Yazmaya dön" leads back to the box they typed in', async (_name, before) => {
    open()
    act(() => {
      box('KR').focus()
    })
    type(box('KR'), '10')
    box('KR').setSelectionRange(1, 1)
    for (const kind of before) {
      if (kind === 'close') closes()
      else escape(host().querySelector('dialog'))
    }
    closes()
    // Chrome forgets it where the window was closed.
    box('KR').setSelectionRange(0, 0)
    await click(button(formTr.stay))
    expect(question()).toBeNull()
    expect(document.activeElement).toBe(box('KR'))
    expect(box('KR').selectionStart).toBe(1)
  })

  it('nor does the focus leave the box while it is being saved', async () => {
    held()
    open()
    type(box('KR'), '10')
    act(() => {
      box('KR').focus()
    })
    act(() => {
      host()
        .querySelector('form')
        ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await flush()
    closes()
    expect(question()).toBeNull()
    expect(document.activeElement).toBe(box('KR'))
  })
})

describe('while it is being saved', () => {
  it('neither closes nor asks, by the button or by Escape', async () => {
    held()
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    await click(button('Vazgeç'))
    escape(host().querySelector('dialog'))
    expect(question()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(box('KR').readOnly).toBe(true)
  })

  it('opens again when the browser closes it, also with nothing left to lose', async () => {
    held()
    open({ ...TARIFF, oneOf: [] })
    await click(button('Kaydet'))
    const dialog = host().querySelector('dialog')
    act(() => {
      dialog?.removeAttribute('open')
      dialog?.dispatchEvent(new Event('close'))
    })
    expect(dialog?.open).toBe(true)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('no longer says what the attempt before it was refused for', async () => {
    server.answers = [
      refuse('validation_failed', [{ path: 'rates.percent', item: 'road', code: 'too_large' }]),
    ]
    held()
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(alert()).not.toBe('')
    expect(box('KR').getAttribute('aria-invalid')).toBe('true')
    await click(button('Kaydet'))
    expect(server.sent).toHaveLength(2)
    expect(alert()).toBe('')
    expect(box('KR').getAttribute('aria-invalid')).toBe('false')
  })
})

describe('the question before it closes', () => {
  it('goes at the first Escape, and the window stays', async () => {
    open()
    type(box('KR'), '10')
    escape(host().querySelector('dialog'))
    expect(question()).not.toBeNull()
    escape(question())
    await flush()
    expect(question()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not say "not saved" where nobody knows, and the page is told to look', async () => {
    server.answers = [refuse('network_error'), refuse('validation_failed')]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(alert()).toBe(formTr.outcome_unknown)
    // a refusal of the second attempt says nothing of the first
    await click(button('Kaydet'))
    await click(button('Vazgeç'))
    expect(question()?.textContent).toContain(formTr.leave_unknown_text)
    expect(question()?.textContent).not.toContain(formTr.leave_text)
    await click(button(formTr.leave_unknown))
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('is not asked where nobody knows and nothing is left in the boxes; the page is told to look', async () => {
    server.answers = [refuse('network_error')]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    type(box('KR'), '')
    await click(button('Vazgeç'))
    expect(question()).toBeNull()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true)
  })

  it.each([
    ['id_taken', true],
    ['key_taken', false],
  ])('after %s the page has to look again: %s', async (code, mayBeSaved) => {
    server.answers = [refuse(code)]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    await click(button('Vazgeç'))
    expect(question()?.textContent).toContain(formTr.leave_text)
    await click(button(formTr.leave))
    expect(onClose).toHaveBeenCalledExactlyOnceWith(mayBeSaved)
  })

  it('an attempt whose id was used for something else is made again with another one', async () => {
    server.answers = [refuse('request_taken')]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(alert()).toBe(messages.tr.error_request_taken)
    await click(button('Kaydet'))
    const [first, second] = server.sent
    expect(second).toEqual({ ...first, requestId: expect.any(String) as string })
    expect(second?.requestId).not.toBe(first?.requestId)
  })

  it('a needed field that is closed to the person is said as such, without its name', async () => {
    server.answers = [refuse('validation_failed', [{ path: '', code: 'closed_to_you' }])]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(alert()).toBe(writeTr.closed_to_you)
  })

  it('knows again once an attempt was saved', async () => {
    server.answers = [refuse('network_error')]
    open()
    type(box('KR'), '10')
    await click(button(NEXT))
    await click(button(NEXT))
    expect(server.sent[1]).toEqual(server.sent[0])
    await click(button('Vazgeç'))
    expect(onClose).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('is asked by the browser when the tab closes, only while something is typed', () => {
    const leaves = (): boolean =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    open()
    expect(leaves()).toBe(true)
    type(box('KR'), '10')
    expect(leaves()).toBe(false)
    type(box('KR'), '')
    expect(leaves()).toBe(true)
  })
})

describe('a press that takes the keyboard out of a box', () => {
  it.each([
    ['pointerdown', 'pointerup'],
    ['mousedown', 'mouseup'],
    ['pointerdown', 'pointercancel'],
  ])('moves nothing between %s and %s', async (down, up) => {
    open()
    type(box('KR'), '150')
    press(button('Vazgeç'), down)
    blur(box('KR'))
    await flush()
    expect(host().querySelector('.field-error')).toBeNull()
    press(button('Vazgeç'), up)
    expect(host().querySelector('.field-error')).toBeNull()
    await flush()
    expect(host().querySelector('.field-error')?.textContent).toBe('Sayı en çok 100 olmalı.')
  })
})

describe('what no box can say is said above the buttons', () => {
  it('that none of the values that are needed is here', async () => {
    open({ ...TARIFF, oneOf: ['elsewhere'] })
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(server.sent).toEqual([])
    expect(alert()).toBe(formTr.not_from_here)
    expect(document.activeElement?.getAttribute('role')).toBe('alert')
    expect(host().textContent).not.toContain('elsewhere')
  })

  it('that ends which stand apart are the wrong way round, until they are not', async () => {
    const [first, ...others] = TARIFF.sections
    const fields = first?.fields ?? []
    const apart: FormDefinition = {
      ...TARIFF,
      sections: [
        { fields: fields.filter(({ path }) => path !== 'width_max') },
        { fields: fields.filter(({ path }) => path === 'width_max') },
        ...others,
      ],
    }
    open(apart)
    type(box('KR'), '10')
    type(box('Width, min'), '6')
    type(box('Width, max'), '2')
    await click(button('Kaydet'))
    expect(server.sent).toEqual([])
    expect(alert()).toBe(`Width: ${formTr.range_reversed}`)
    type(box('Width, max'), '8')
    expect(alert()).toBe('')
  })
})

describe('how a value is given', () => {
  it('sends options in the order of the list, not of the presses', async () => {
    open()
    await click(tick('RL'))
    await click(tick('KT'))
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(server.sent[0]?.values).toMatchObject({ shapes: ['box', 'tube'] })
  })

  it('reads a number in the language of the reader', async () => {
    open(TARIFF, 'en')
    type(box('Width Min'), '1.250')
    type(box('RD'), '10')
    await click(button('Save'))
    expect(server.sent[0]?.values).toMatchObject({ width_min: 1.25 })
  })

  it('gives inches a keyboard with "/", other numbers one of digits', () => {
    open()
    expect(box('Width En az').inputMode).toBe('text')
    expect(box('KR').inputMode).toBe('decimal')
  })

  it('reads out the help that stands once under several numbers with each of them', () => {
    open()
    for (const name of ['KR', 'HV'])
      expect(describedBy(box(name))).toContain('Boş: bir şey söylemez.')
  })

  it('reads out the whole name of an option after its short one', async () => {
    open()
    expect(tick('KT').title).toBe('Kutu (KT)')
    await click(button('Region: Hepsi'))
    expect(tick('Kuzey').title).toBe('')
  })

  it('says of a field that it is needed before anything is tried', () => {
    const options = [{ id: 'me', label: { tr: 'Ben' }, active: true }]
    const field = (path: string, rule: Partial<FormField['rule']>): FormField => ({
      ...{ path, label: { tr: path } },
      rule: { type: 'choice', required: true, options, ...rule },
    })
    const one = withField(TARIFF, field('who', {}))
    open(withField(one, field('whom', { many: true })))
    expect(host().querySelector('select')?.getAttribute('aria-required')).toBe('true')
    const group = button('whom: Seçilmedi').closest<HTMLElement>('[role="group"]')
    expect(group && describedBy(group)).toBe(formTr.needed)
    expect(host().textContent.split(formTr.needed)).toHaveLength(3)
  })
})
