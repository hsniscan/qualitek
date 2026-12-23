import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Locale } from '../messages.ts'
import { TARIFF, withField, withoutField } from '../test/form-fixtures.ts'
import { blur, click, describedBy, flush, type } from '../test/harness.tsx'
import { formTr } from './messages-form.ts'
import { RecordFormDialog } from './RecordFormDialog.tsx'
import type { FormDefinition } from './types.ts'
import type { NewRecord, SaveResult } from './use-record-form.ts'

// The window itself, with a server that is only a function (decision 0023, criteria N1, N2, N4, N5).

let host: HTMLDivElement
let root: Root
let sent: NewRecord[]
let answers: (() => Promise<SaveResult>)[]
const onClose = vi.fn()

const OK = (): Promise<SaveResult> => Promise.resolve({ ok: true })
const refuse =
  (code: string, fields?: Extract<SaveResult, { readonly ok: false }>['fields']) =>
  (): Promise<SaveResult> =>
    Promise.resolve({ ok: false, code, ...(fields === undefined ? {} : { fields }) })

const save = (record: NewRecord): Promise<SaveResult> => {
  sent.push(record)
  return (answers.shift() ?? OK)()
}

function open(form: FormDefinition = TARIFF, locale: Locale = 'tr'): void {
  act(() => {
    root.render(<RecordFormDialog locale={locale} form={form} save={save} onClose={onClose} />)
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  sent = []
  answers = []
  onClose.mockReset()
})
afterEach(() => {
  act(() => {
    root.unmount()
  })
  host.remove()
})

const nameOf = (element: Element): string =>
  (element.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent.trim() ?? '')
    .join(' ')

function box(name: string): HTMLInputElement {
  const found = [...host.querySelectorAll<HTMLInputElement>('input[type="text"], textarea')].find(
    (one) => nameOf(one) === name,
  )
  if (found === undefined) throw new Error(`no box "${name}"`)
  return found
}
const has = (name: string): boolean =>
  [...host.querySelectorAll('input[type="text"], textarea')].some((one) => nameOf(one) === name)

function tick(name: string): HTMLInputElement {
  const label = [...host.querySelectorAll('label')].find((one) => one.textContent.trim() === name)
  const input = label?.querySelector('input')
  if (!input) throw new Error(`no option "${name}"`)
  return input
}
function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find((one) =>
    [one.textContent.trim(), one.getAttribute('aria-label')].includes(name),
  )
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found
}
const reads = (): string | undefined =>
  host.querySelector('.form-reads')?.lastElementChild?.textContent.trim()
const escape = (dialog: Element | null): void => {
  act(() => {
    dialog?.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
}
const question = (): HTMLDialogElement | null => host.querySelector('dialog dialog')

describe('what the window shows', () => {
  it('starts empty, on the first field, and suggests nothing (N1)', () => {
    open()
    expect(host.querySelector('h2')?.textContent).toBe('Tarife ekle')
    expect(document.activeElement).toBe(tick('KT'))
    expect(host.querySelectorAll('input:checked')).toHaveLength(0)
    for (const one of host.querySelectorAll<HTMLInputElement>('input[type="text"]'))
      expect(one.value).toBe('')
  })

  it('shows what an empty choice means, short names, and no option that is out of use (N2)', () => {
    open()
    const button_ = button('Region: Hepsi')
    expect(button_.textContent).toBe('Hepsi')
    expect(describedBy(tick('KT').closest('[role="group"]') as HTMLElement)).toMatch(/^Hepsi; /u)
    expect(host.textContent).not.toContain('Sandık')
  })

  it('names both ends of a range and its unit for who cannot see how they stand', () => {
    open()
    expect(describedBy(box('Width En az'))).toBe('inç')
    expect(describedBy(box('Width en çok'))).toBe('inç')
  })

  it('says the sentence while it is filled in, in the language of the reader (N4)', async () => {
    open()
    expect(reads()).toBe('Bütün paketlerde')
    await click(tick('RL'))
    await click(tick('KT'))
    type(box('Width En az'), '2')
    type(box('KR'), '10')
    expect(reads()).toBe('KT ve RL paketlerinde, 2 inç ve üstünde: KR %10')
    expect(describedBy(button('Kaydet'))).toContain(reads())
    open(TARIFF, 'en')
    expect(reads()).toBe('BX and TB parcels, 2 inch and over: RD 10%')
  })

  it('chooses from a list behind a button, which says what is chosen', async () => {
    open()
    await click(button('Region: Hepsi'))
    await click(tick('Güney'))
    await click(tick('Kuzey'))
    expect(button('Region: Kuzey, Güney').getAttribute('aria-expanded')).toBe('true')
    expect(reads()).toContain('Kuzey ve Güney bölgesinde')
  })

  it('has neither the sentence nor a word about it for who does not see one of its fields', () => {
    open(withoutField(TARIFF, 'regions'))
    expect(host.querySelector('.form-reads')).toBeNull()
    expect(host.textContent).not.toContain('okunur')
    expect(button('Kaydet').hasAttribute('aria-describedby')).toBe(false)
  })

  it('unfolds what few records need and goes there', async () => {
    open()
    expect(has('DZ')).toBe(false)
    await click(button('Öteki yollar'))
    expect(document.activeElement).toBe(box('DZ'))
    await click(button('Not ekle'))
    expect(document.activeElement).toBe(box('Not'))
  })

  it('says of a kind of field it cannot write yet that it cannot', () => {
    const rule = { type: 'link', required: false }
    open(withField(TARIFF, { path: 'by', label: { tr: 'Taşıyan' }, rule }))
    expect(host.textContent).toContain(formTr.not_here)
  })
})

describe('what is not saved, and why', () => {
  it('needs one of the values the definition names (N2)', async () => {
    open()
    await click(tick('KT'))
    await click(button('Kaydet'))
    expect(sent).toEqual([])
    expect(host.textContent).toContain(formTr.one_needed)
    expect(document.activeElement).toBe(box('KR'))
    expect(describedBy(box('KR'))).toContain(formTr.one_needed)
    type(box('KR'), '0')
    expect(host.textContent).not.toContain(formTr.one_needed)
  })

  it('says so wherever those values stand, also where they are folded and are no numbers', async () => {
    const [first] = TARIFF.sections
    const fields = first?.fields.filter(({ path }) => path === 'shapes') ?? []
    const other = {
      fields: [{ path: 'n', label: { tr: 'N' }, rule: { type: 'text', required: false } }],
    }
    open({ ...TARIFF, oneOf: ['shapes'], sections: [other, { folded: true, fields }] })
    await click(button('Kaydet'))
    expect(document.activeElement).toBe(tick('KT'))
    expect(host.textContent).toContain(formTr.one_needed)
  })

  it('refuses ends the wrong way round, once both are left', async () => {
    open()
    type(box('KR'), '10')
    type(box('Width En az'), '6')
    blur(box('Width En az'))
    type(box('Width en çok'), '2')
    expect(host.textContent).not.toContain(formTr.range_reversed)
    blur(box('Width en çok'))
    expect(host.textContent).toContain(formTr.range_reversed)
    await click(button('Kaydet'))
    expect(sent).toEqual([])
    expect(document.activeElement).toBe(box('Width En az'))
  })

  it('says what is wrong with a number when it is left, and no sentence meanwhile', async () => {
    open()
    type(box('KR'), '150')
    expect(host.querySelector('.field-error')).toBeNull()
    blur(box('KR'))
    expect(host.querySelector('.field-error')?.textContent).toBe('Sayı en çok 100 olmalı.')
    expect(box('KR').getAttribute('aria-invalid')).toBe('true')
    expect(reads()).toBe(formTr.reads_waits)
    await click(button('Kaydet'))
    expect(sent).toEqual([])
  })

  it('reads a fraction, and says why it cannot tell what 1.250 is', async () => {
    open()
    type(box('KR'), '10')
    type(box('Width En az'), '1.250')
    blur(box('Width En az'))
    expect(describedBy(box('Width En az'))).toContain('iki ayrı sayı')
    type(box('Width En az'), '3/4')
    await click(button('Kaydet'))
    expect(sent[0]?.values).toMatchObject({ width_min: 0.75 })
  })

  it('opens the folded part a needed field stands in', async () => {
    const note = { path: 'why', label: { tr: 'Neden' }, rule: { type: 'text', required: true } }
    open({ ...TARIFF, sections: [...TARIFF.sections, { folded: true, fields: [note] }] })
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(document.activeElement).toBe(box('Neden'))
    expect(host.textContent).toContain(formTr.required)
  })
})

describe('saving', () => {
  it('sends the values with ids made here, and closes', async () => {
    open()
    await click(tick('KT'))
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(sent).toHaveLength(1)
    expect(sent[0]?.values).toEqual({ shapes: ['box'], rates: { road: { percent: 10 } } })
    expect(sent[0]?.id).toMatch(/^[0-9a-f-]{36}$/u)
    expect(sent[0]?.requestId).not.toBe(sent[0]?.id)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('sends one request for two presses, of either button (N5)', async () => {
    let answer: (result: SaveResult) => void = () => undefined
    answers = [() => new Promise((resolve) => (answer = resolve))]
    open()
    type(box('KR'), '10')
    act(() => {
      button('Kaydet').click()
      button('Kaydet').click()
      button('Kaydet ve yenisini ekle').click()
    })
    await flush()
    const busy = host.querySelector<HTMLButtonElement>('button[type="submit"]')
    expect(busy?.textContent).toBe(formTr.saving)
    if (busy) await click(busy)
    expect(sent).toHaveLength(1)
    // what is on its way does not change, and the window waits for it
    type(box('KR'), '99')
    expect(box('KR').value).toBe('10')
    escape(host.querySelector('dialog'))
    expect(onClose).not.toHaveBeenCalled()
    answer({ ok: true })
    await flush()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('tries again with the same ids; changed values are another request about the same record', async () => {
    answers = [refuse('network_error'), refuse('network_error'), OK]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(host.querySelector('.form-foot [role="alert"]')?.textContent).toContain('ulaşılamadı')
    expect(document.activeElement?.getAttribute('role')).toBe('alert')
    expect(box('KR').value).toBe('10')
    await click(button('Kaydet'))
    type(box('KR'), '20')
    await click(button('Kaydet'))
    const [first, second, third] = sent
    expect(second).toEqual(first)
    expect(third?.id).toBe(first?.id)
    expect(third?.requestId).not.toBe(first?.requestId)
  })

  it('survives a save that throws', async () => {
    answers = [() => Promise.reject(new Error('x'))]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(host.textContent).toContain(formTr.not_saved)
    await click(button('Kaydet'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('marks the field the server refuses until it is changed', async () => {
    answers = [
      refuse('validation_failed', [{ path: 'rates.percent', item: 'sea', code: 'too_large' }]),
    ]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(document.activeElement).toBe(box('DZ'))
    expect(describedBy(box('DZ'))).toContain('Sayı en çok 100 olmalı.')
    type(box('DZ'), '5')
    expect(box('DZ').getAttribute('aria-invalid')).toBe('false')
  })

  it('does not speak of marked fields when the refused one is not here', async () => {
    answers = [refuse('validation_failed', [{ path: 'hidden', code: 'required' }])]
    open()
    type(box('KR'), '10')
    await click(button('Kaydet'))
    expect(host.querySelector('.form-foot [role="alert"]')?.textContent).toBe(formTr.not_saved)
  })

  it('empties the window for the next one, which is another record', async () => {
    open()
    await click(tick('KT'))
    type(box('KR'), '10')
    await click(button('Kaydet ve yenisini ekle'))
    expect(onClose).not.toHaveBeenCalled()
    expect(box('KR').value).toBe('')
    expect(tick('KT').checked).toBe(false)
    expect(document.activeElement).toBe(tick('KT'))
    expect(host.querySelector('[role="status"]')?.textContent).toBe(formTr.saved_next)
    expect(host.querySelector('.field-error')).toBeNull()
    type(box('KR'), '10')
    expect(host.querySelector('[role="status"]')?.textContent).toBe('')
    await click(button('Kaydet'))
    expect(sent[1]?.id).not.toBe(sent[0]?.id)
    expect(sent[1]?.requestId).not.toBe(sent[0]?.requestId)
  })
})

describe('leaving', () => {
  it('closes at once when nothing is typed', async () => {
    open()
    await click(button('Vazgeç'))
    escape(host.querySelector('dialog'))
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(question()).toBeNull()
  })

  it('asks before what was typed is lost, by the button and by Escape', async () => {
    open()
    type(box('KR'), '10')
    escape(host.querySelector('dialog'))
    expect(question()?.textContent).toContain(formTr.leave_text)
    await click(button(formTr.stay))
    expect(question()).toBeNull()
    expect(box('KR').value).toBe('10')
    await click(button('Vazgeç'))
    expect(onClose).not.toHaveBeenCalled()
    await click(button(formTr.leave))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('opens again and asks when the browser closed it by itself', () => {
    open()
    type(box('KR'), '10')
    const dialog = host.querySelector('dialog')
    act(() => {
      dialog?.removeAttribute('open')
      dialog?.dispatchEvent(new Event('close'))
    })
    expect(dialog?.open).toBe(true)
    expect(question()).not.toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })
})

it('does not save when Enter is pressed on an option: it switches it', () => {
  open()
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
  act(() => {
    tick('KT').dispatchEvent(event)
  })
  expect(event.defaultPrevented).toBe(true)
  expect(tick('KT').checked).toBe(true)
  expect(sent).toEqual([])
})
