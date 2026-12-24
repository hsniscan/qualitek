import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, vi } from 'vitest'
import { translator, type Locale } from '../messages.ts'
import { fakeRows, TREES, type FakeRows, type FakeRowsOptions } from '../test/grid-fixtures.ts'
import { GridPanel, type GridPanelProps } from './GridPanel.tsx'
import type { GridView, RowSource } from './types.ts'

// A table in jsdom, which lays nothing out: how big it is on screen is said here.

globalThis.IS_REACT_ACT_ENVIRONMENT = true

export const SIZE = { width: 1200, height: 472 }

let container: HTMLDivElement
let root: Root
const size = { ...SIZE }
/** Told when the size of something changes, as the browser does. */
const watchers = new Set<() => void>()

/** The window becomes another size, or the text larger. */
export function resizeGrid(room: Partial<typeof SIZE>): void {
  Object.assign(size, room)
  act(() => {
    for (const watcher of [...watchers]) watcher()
  })
}

/** Gives every table of the tests its size; also for a page with a table in it. */
export function layOutGrids(): void {
  beforeEach(() => {
    Object.assign(size, SIZE)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        readonly #callback: () => void
        constructor(callback: () => void) {
          this.#callback = callback
        }
        observe(): void {
          watchers.add(this.#callback)
        }
        disconnect(): void {
          watchers.delete(this.#callback)
        }
      },
    )
    for (const [name, side] of [
      ['clientWidth', 'width'],
      ['clientHeight', 'height'],
    ] as const) {
      vi.spyOn(HTMLElement.prototype, name, 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('grid-scroller') ? size[side] : 0
      })
    }
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
}

export function setupGrid(): void {
  layOutGrids()
  beforeEach(() => {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })
}

export interface OpenOptions extends Partial<FakeRowsOptions> {
  readonly view?: GridView
  readonly locale?: Locale
  readonly room?: Partial<typeof SIZE>
  /** Leaves the first answer waiting. */
  readonly unanswered?: true
  readonly panel?: Partial<GridPanelProps>
}

export interface OpenGrid {
  readonly rows: FakeRows
  readonly show: (source: RowSource) => void
}

export async function openGrid(options: OpenOptions = {}): Promise<OpenGrid> {
  const { view = TREES, locale = 'tr', room = {}, unanswered, panel = {}, ...rest } = options
  Object.assign(size, room)
  const rows = fakeRows({ total: 1_000, ...rest })
  const show = (source: RowSource): void => {
    act(() => {
      root.render(
        <>
          <button type="button" id="before" />
          <GridPanel {...{ locale, view, source, ...panel }} t={translator(locale)} />
        </>,
      )
    })
  }
  show(rows)
  if (unanswered !== true) await answer(rows)
  return { rows, show }
}

export const answer = (rows: FakeRows): Promise<void> => act(() => rows.answer())

export const query = (selector: string): HTMLElement => {
  const found = container.querySelector<HTMLElement>(selector)
  if (found === null) throw new Error(`no ${selector}`)
  return found
}
export const all = (selector: string): readonly HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>(selector),
]
export const text = (selector: string): string => query(selector).textContent.trim()

/** The row of the table at a place, as it is drawn. */
export const rowAt = (row: number): HTMLElement | null =>
  container.querySelector<HTMLElement>(`.grid-body > [data-row="${String(row)}"]`)
export const cellAt = (row: number, column: number): HTMLElement => {
  const found = rowAt(row)?.querySelector<HTMLElement>(`[data-column="${String(column)}"]`)
  if (found == null) throw new Error(`no cell ${String(row)} ${String(column)}`)
  return found
}
export const heading = (name: string): HTMLElement => {
  const found = all('[role="columnheader"]').find((one) => one.getAttribute('aria-label') === name)
  if (found === undefined) throw new Error(`no heading ${name}`)
  return found
}

/** Does something, and tells of the scrolling that came of it, as a browser would. */
function during(work: () => void): void {
  const scroller = query('.grid-scroller')
  const before = [scroller.scrollTop, scroller.scrollLeft].join()
  act(work)
  if ([scroller.scrollTop, scroller.scrollLeft].join() !== before) scrollBy({})
}

export function click(element: Element): void {
  during(() => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

export function press(key: string, held: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held })
  during(() => {
    document.activeElement?.dispatchEvent(event)
  })
  return event
}

/** What a person types into a field, all at once. */
export function typeIn(field: HTMLInputElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

export function scrollBy({ top, left }: { readonly top?: number; readonly left?: number }): void {
  const scroller = query('.grid-scroller')
  act(() => {
    if (top !== undefined) scroller.scrollTop = top
    if (left !== undefined) scroller.scrollLeft = left
    scroller.dispatchEvent(new Event('scroll'))
  })
}

/** Which record and column the focus is in. */
export function focusIn(): string {
  const cell = document.activeElement
  const row = cell?.closest('[data-row]')
  if (cell === null || row == null) return cell?.className ?? 'nowhere'
  const name = all('[role="columnheader"]').find(
    (one) => one.getAttribute('aria-colindex') === cell.getAttribute('aria-colindex'),
  )
  const isHeading = row.getAttribute('data-row') === '-1'
  const record = isHeading
    ? 'heading'
    : (row.querySelector('[data-column="2"]')?.textContent ?? '?')
  return `${record} · ${name?.getAttribute('aria-label') ?? '?'}`
}
