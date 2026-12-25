import { act } from 'react'
import { vi } from 'vitest'
import { all, cellAt, hand, resizeGrid } from '../test-support.tsx'
import { TOTAL } from './test-new-rows.ts'
import { openTable, type OpeningTable } from './test-opening.tsx'
import { box, settle, typeInto, type Opened } from './test-table.tsx'

// The page a new row is filled in on, on a narrow screen, with a finger.

/** So high that every row is drawn. */
export const PHONE = { width: 390, height: 6_000 } as const
/** Longer than two touches of a finger are apart. */
export const LATER_MS = 800

export async function openPhone(
  options: Parameters<typeof openTable>[0] = {},
): Promise<OpeningTable> {
  const table = await openTable({ total: TOTAL, ...options })
  resizeGrid(PHONE)
  await settle()
  return table
}

/** By what it says, or is called. */
const named = (within: ParentNode, name: string): HTMLElement | undefined =>
  [...within.querySelectorAll<HTMLElement>('button')].find(
    (one) =>
      (one.getAttribute('aria-label') ??
        // Beside it stands how many of them are filled in.
        (one.querySelector('.row-page-filled')?.previousSibling ?? one).textContent?.trim()) ===
      name,
  )
const must = (found: HTMLElement | null | undefined, what: string): HTMLElement => {
  if (found == null) throw new Error(`no ${what}`)
  return found
}
export const page = (): HTMLDialogElement | null =>
  document.querySelector('[data-row-page]')?.closest('dialog') ?? null
export const sheet = (): HTMLDialogElement | null => document.querySelector('dialog.edit-sheet')
export const question = (): HTMLDialogElement | null =>
  document.querySelector('dialog.row-question')
export const window_ = (): HTMLDialogElement | null => document.querySelector('dialog.form-dialog')
export const onPage = (): HTMLDialogElement => must(page(), 'page') as HTMLDialogElement

/** A finger comes down and goes up again: at once, however shortly after the one before. */
export function touch(element: Element): void {
  hand('pointerdown', element, { by: 'touch' })
  hand('pointerup', element, { by: 'touch' })
  if (element.isConnected) hand('click', element, { by: 'touch' })
}
/** The clock of the page, which only this moves, and with it the timers. */
let now = 0
export const clockOfPage = {
  begin: (spy: (now: () => number) => void): void => {
    now = 1_000
    spy(() => now)
  },
  later: (ms = LATER_MS): void => {
    now += ms
    act(() => {
      vi.advanceTimersByTime(ms)
    })
  },
}

/** As somebody presses who looks first. */
export const tap = (within: ParentNode | null, name: string): void => {
  clockOfPage.later()
  touch(must(within === null ? undefined : named(within, name), `button ${name}`))
}
/** The same place once more, before anybody could have seen what the first touch has done. */
export const tapTwice = (within: ParentNode | null, name: string): void => {
  tap(within, name)
  clockOfPage.later(150)
  // Whatever lies there now has the same place at the foot of the page.
  const after = [question(), sheet(), window_(), page()].find((one) => one !== null)
  const found = after === undefined ? undefined : named(after, name)
  if (found !== undefined) touch(found)
}
export const add = (): void => {
  clockOfPage.later()
  const found = all('button').find((one) => one.textContent.trim() === 'Yeni Ağaç')
  touch(must(found, 'button of a new row'))
}
export const field = (name: string): HTMLElement => {
  const found = [...onPage().querySelectorAll<HTMLElement>('[data-field]')].find(
    (one) => one.querySelector('.row-field-name')?.textContent === name,
  )
  return must(found, `field ${name}`)
}
export const says = (name: string): string =>
  field(name).querySelector('.row-field-value')?.textContent.trim() ?? ''
export const names = (): readonly string[] =>
  [...onPage().querySelectorAll('.row-field-name')].map((one) => one.textContent)
export const looksLike = (name: string, look: string): boolean =>
  field(name).classList.contains(`is-${look}`)
export const isMarked = (name: string): boolean => looksLike(name, 'marked')
export const openField = (name: string): void => {
  clockOfPage.later()
  touch(must(field(name).querySelector<HTMLElement>('.row-field-line'), name))
}
/** Into a field, and "Tamam". */
export const fill = (name: string, text: string): void => {
  openField(name)
  typeInto(text)
  tap(sheet(), 'Tamam')
}
/** What is said over the fields, one thing after the other. */
export const notes = (): string => {
  const said: string[] = []
  const walk = document.createTreeWalker(
    must(onPage().querySelector<HTMLElement>('.row-page-notes'), 'notes'),
    NodeFilter.SHOW_TEXT,
  )
  while (walk.nextNode() !== null) said.push(walk.currentNode.textContent?.trim() ?? '')
  return said.filter((one) => one !== '').join(' ')
}
export const values = ({ opened }: { readonly opened: readonly Opened[] }): readonly object[] =>
  opened.map((one) => one.values)
/** The merged cell of a row under the list. */
export const numberCell = (row: number): HTMLElement => cellAt(TOTAL + row, 0)

/** The uppermost window. */
const uppermost = (): HTMLDialogElement =>
  must([...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1), 'window') as never

/** The three ways in which a browser tells of the back button. */
export const BACK = {
  /** Chrome on Android, before the window is closed. */
  cancel: () => {
    act(() => {
      uppermost().dispatchEvent(new Event('cancel', { cancelable: true }))
    })
  },
  /** The same when the person has touched nothing since: it is closed, and that is all that is said. */
  close: () => {
    act(() => {
      const top = uppermost()
      top.removeAttribute('open')
      top.dispatchEvent(new Event('close'))
    })
  },
  /** Any other: a step back in the history. */
  history: () => {
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
  },
} as const
export type BackWay = keyof typeof BACK
export const BACK_WAYS = Object.keys(BACK) as readonly BackWay[]

/** A whole tree in a plot that is there: W07 in B-1, oak. */
export async function fillFirst(): Promise<void> {
  fill('Bölge', 'B-1')
  await settle()
  fill('Ağaç no', 'W07')
  fill('Tür', 'Meşe')
  await settle()
}
export const isBoxOpen = (): boolean => box() !== null
