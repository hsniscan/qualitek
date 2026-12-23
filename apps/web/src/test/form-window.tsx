import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, vi } from 'vitest'
import { RecordFormDialog } from '../form/RecordFormDialog.tsx'
import type { FormDefinition } from '../form/types.ts'
import type { NewRecord, SaveResult } from '../form/use-record-form.ts'
import type { Locale } from '../messages.ts'
import { TARIFF } from './form-fixtures.ts'

// The window a record is added in, on its own, with a server that is only a function.

let host: HTMLDivElement
let root: Root
/** What was sent, and what is answered: in turn, then "saved". */
export const server: { sent: NewRecord[]; answers: (() => Promise<SaveResult>)[] } = {
  ...{ sent: [], answers: [] },
}
export const onClose = vi.fn<(mayBeSaved: boolean) => void>()

export const OK = (): Promise<SaveResult> => Promise.resolve({ ok: true })
export const refuse =
  (code: string, fields?: Extract<SaveResult, { readonly ok: false }>['fields']) =>
  (): Promise<SaveResult> =>
    Promise.resolve({ ok: false, code, ...(fields === undefined ? {} : { fields }) })

const save = (record: NewRecord): Promise<SaveResult> => {
  server.sent.push(record)
  return (server.answers.shift() ?? OK)()
}

/** An answer that is given when the test says so. */
export function held(): { readonly answer: (result: SaveResult) => void } {
  let resolve: (result: SaveResult) => void = () => undefined
  server.answers.push(() => new Promise((done) => (resolve = done)))
  return {
    answer: (result) => {
      resolve(result)
    },
  }
}

export function open(form: FormDefinition = TARIFF, locale: Locale = 'tr'): void {
  act(() => {
    root.render(<RecordFormDialog locale={locale} form={form} save={save} onClose={onClose} />)
  })
}

export function setupWindow(): () => HTMLDivElement {
  beforeEach(() => {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    server.sent = []
    server.answers = []
    onClose.mockReset()
  })
  afterEach(() => {
    act(() => {
      root.unmount()
    })
    host.remove()
  })
  return () => host
}

const nameOf = (element: Element): string =>
  (element.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent.trim() ?? '')
    .join(' ')

export function box(name: string): HTMLInputElement {
  const found = [...host.querySelectorAll<HTMLInputElement>('input[type="text"], textarea')].find(
    (one) => nameOf(one) === name,
  )
  if (found === undefined) throw new Error(`no box "${name}"`)
  return found
}
export const has = (name: string): boolean =>
  [...host.querySelectorAll('input[type="text"], textarea')].some((one) => nameOf(one) === name)

export function tick(name: string): HTMLInputElement {
  const label = [...host.querySelectorAll('label')].find((one) => one.textContent.trim() === name)
  const input = label?.querySelector('input')
  if (!input) throw new Error(`no option "${name}"`)
  return input
}
export function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find((one) =>
    [one.textContent.trim(), one.getAttribute('aria-label')].includes(name),
  )
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found
}
export const reads = (): string | undefined =>
  host.querySelector('.form-reads')?.lastElementChild?.textContent.trim()
export const escape = (dialog: Element | null): void => {
  act(() => {
    dialog?.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
}
export const question = (): HTMLDialogElement | null => host.querySelector('dialog dialog')
