import { act } from 'react'
import { describe, it, vi } from 'vitest'
import { all, press, query, resizeGrid, rowAt, scrollBy, setupGrid } from '../test-support.tsx'
import type { GridView } from '../types.ts'
import { box, openWoods, settle, typeInto, WOODS, type Woods } from './test-table.tsx'

// One rule holds whatever happens meanwhile (decision 0024, section 1): what is typed after a cell was chosen
// goes whole into the cells it was typed for; or, from where it is let go of, none of it goes anywhere until the
// person chooses a cell again, and they are told. Here somebody types codes that are all different while pages
// come, lists change and records go and come back. A code that is saved in part, in another record, or not at
// all without a word, breaks the rule.

setupGrid()
vi.setConfig({ testTimeout: 30_000 })

const TOTAL = 300
const KEPT: ReadonlySet<string> = new Set(['tree_no', 'note', 'last'])
/** The number of the tree and two cells to write in. */
const VIEW: GridView = {
  ...WOODS,
  columns: WOODS.columns
    .filter(({ path }) => KEPT.has(path))
    .map(({ write, ...column }) =>
      column.path === 'tree_no' || write === undefined ? column : { ...column, write },
    ),
}
const NOTE = 1
const LAST = 2
const FIELD = ['', 'note', 'last'] as const
const SPACING = 28

interface Token {
  readonly text: string
  /** Trees it may go to: that of the row, or whatever comes in the place that was chosen. Empty: none. */
  readonly trees: () => readonly number[]
  readonly column: number
  /** All that was said since it was begun. */
  readonly said: string[]
  /** Some of it was typed while they stood nowhere. */
  isBroken: boolean
  isDone: boolean
  isDropped: boolean
}
interface Place {
  row: number
  column: number
  /** Where Enter leads back to. */
  run: number
}

function dice(seed: number): (sides: number) => number {
  let state = seed * 7919 + 17
  return (sides) => {
    state = (state * 48_271) % 2_147_483_647
    return state % sides
  }
}

class Person {
  readonly #woods: Woods
  readonly #roll: (sides: number) => number
  readonly #tokens: Token[] = []
  readonly #trail: string[] = []
  /** Which tree stands where, in every state this list has had; another list has its own. */
  #orders: number[][]
  /** Where what they type goes; null: they have been put out of their cell, and chose none since. */
  #place: Place | null = null
  /** The letters wait: the cell on screen is the first of them, not the one they are in by now. */
  #waits = false
  #spare = TOTAL
  #away: number | null = null
  #isKitThere: boolean

  constructor(woods: Woods, roll: (sides: number) => number, order: number[], isKitThere: boolean) {
    this.#woods = woods
    this.#roll = roll
    this.#orders = [order]
    this.#isKitThere = isKitThere
  }

  get #order(): number[] {
    return this.#orders.at(-1) ?? []
  }
  #note(what: string): void {
    this.#trail.push(what)
  }
  #fail(what: string): never {
    throw new Error(`${what}\n  ${this.#trail.slice(-40).join('\n  ')}`)
  }

  #cell(): HTMLElement | null {
    return query('.grid-body').querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')
  }
  #rowOf(element: Element | null): number {
    return Number(element?.closest('[data-row]')?.getAttribute('data-row') ?? -1)
  }
  #treeIn(row: number): number | null {
    const text = rowAt(row)?.querySelector('[data-column="0"]')?.textContent ?? ''
    return /^A\d+$/.test(text) ? Number(text.slice(1)) : null
  }
  #said(): string {
    return all('.grid-lost, .write-hint')
      .map(({ textContent }) => textContent)
      .join(' ')
  }

  /** Looks at the screen after anything has happened. */
  #look(): void {
    const said = this.#said()
    for (const token of this.#tokens) if (said !== '') token.said.push(said)
    const cell = this.#cell()
    if (cell === null && this.#place !== null) {
      this.#note('  out of the cell')
      this.#place = null
    }
    if (box() !== null) this.#waits = false
    if (this.#place !== null && !this.#waits && cell !== null) {
      const row = this.#rowOf(cell)
      const column = Number(cell.getAttribute('data-column') ?? this.#place.column)
      this.#place = { ...this.#place, row, column }
    }
    for (const token of this.#tokens)
      if (!token.isDone && this.#place === null) token.isBroken = true
    this.#check()
  }
  #check(): void {
    for (const { record, changes } of this.#woods.sent) {
      const tree = Number(record.slice('tree-'.length))
      for (const [field, value] of Object.entries(changes)) {
        const token = this.#tokens.find(({ text }) => text === value)
        const what = `${String(value)} was saved in tree ${String(tree)}, ${field}`
        if (token === undefined) this.#fail(`${what}: nobody typed that`)
        if (token.isBroken) this.#fail(`${what}: they stood in no cell while they typed it`)
        if (!token.trees().includes(tree) || FIELD[token.column] !== field)
          this.#fail(`${what}: typed for ${token.trees().join()}, ${FIELD[token.column] ?? '?'}`)
      }
    }
  }

  #key(key: string, held: KeyboardEventInit = {}): void {
    const element = box()
    const before = all('.grid-lost').map(({ textContent }) => textContent)
    if (key.length === 1 && element !== null && document.activeElement === element) {
      const { selectionStart: from, selectionEnd: to, value } = element
      typeInto(value.slice(0, from ?? 0) + key + value.slice(to ?? 0))
    } else press(key, held)
    const now = this.#said()
    if (key.length === 1 && before.some((text) => text.includes('“') && !now.includes(text)))
      this.#fail(`no longer said after another letter: ${before.join()}`)
  }

  async #type(): Promise<void> {
    const text = `M${String(this.#tokens.length + 1).padStart(3, '0')}Z`
    const at = this.#place
    const isLoading = at !== null && this.#treeIn(at.row) === null
    const own = at === null ? null : this.#treeIn(at.row)
    // In the rows of a list that is no longer asked, nothing comes.
    const isOver = query('[role="grid"]').classList.contains('is-stale')
    const orders = this.#orders
    const trees = (): readonly number[] => {
      if (at === null || (isLoading && isOver)) return []
      return isLoading ? orders.map((order) => order[at.row] ?? -1) : [own ?? -1]
    }
    const token: Token = {
      ...{ text, trees, column: at?.column ?? 0, said: [] },
      ...{ isBroken: at === null, isDone: false, isDropped: false },
    }
    this.#tokens.push(token)
    this.#note(
      `${text} for ${at === null ? 'no cell' : `row ${String(at.row)} (${trees().join()})`}`,
    )
    const pause = this.#roll(2) === 0 ? 1 + this.#roll(4) : -1
    for (const [i, letter] of Array.from(text).entries()) {
      if (i === pause) await this.#happens()
      this.#key(letter)
      if (box() === null && this.#place !== null) this.#waits = true
      this.#look()
    }
    await this.#end(token)
  }

  async #end(token: Token): Promise<void> {
    const way = this.#roll(10)
    const place = this.#place
    if (way === 0) {
      this.#note('Escape')
      token.isDropped = true
      this.#key('Escape')
    } else if (way === 1) {
      this.#note('ArrowDown')
      if (place !== null) this.#place = { ...place, run: place.column }
      this.#waits = false
      this.#key('ArrowDown')
      this.#chose()
    } else if (way === 2) await this.#click()
    else if (way === 3 && place?.column === NOTE) {
      this.#note('Tab')
      if (this.#waits) this.#place = { ...place, column: LAST }
      this.#key('Tab')
    } else {
      const isUp = way === 4 && (place?.row ?? 0) > 1
      this.#note(isUp ? 'Shift+Enter' : 'Enter')
      if (this.#waits && place !== null)
        this.#place = { ...place, column: place.run, row: place.row + (isUp ? -1 : 1) }
      this.#key('Enter', { shiftKey: isUp })
    }
    token.isDone = true
    this.#look()
  }

  /** They have chosen a cell: what the screen shows is where they are. */
  #chose(): void {
    const cell = this.#cell()
    if (cell === null) return
    const column = Number(cell.getAttribute('data-column') ?? this.#place?.column ?? LAST)
    this.#place = { row: this.#rowOf(cell), column, run: column }
  }

  async #click(): Promise<void> {
    const rows = [...query('.grid-body').querySelectorAll<HTMLElement>(':scope > [data-row]')]
    const element = rows[this.#roll(rows.length)]
    if (element === undefined) return
    const column = this.#roll(2) === 0 ? NOTE : LAST
    const cell = element.querySelector(`[data-column="${String(column)}"]`)
    const row = this.#rowOf(element)
    this.#note(`click ${cell === null ? 'loading ' : ''}row ${String(row)}, ${FIELD[column]}`)
    const left = column === NOTE ? 200 : 500
    act(() => {
      const event = { bubbles: true, cancelable: true, clientX: left }
      ;(cell ?? element).dispatchEvent(new MouseEvent('click', event))
    })
    if (this.#rowOf(this.#cell()) !== row) this.#fail('the click has led nowhere')
    this.#waits = false
    this.#place = { row, column, run: column }
    await settle()
    this.#look()
  }

  /** What nobody in the table has asked for. */
  async #happens(): Promise<void> {
    const what = this.#roll(9)
    if (what < 3) {
      this.#note('one page')
      await this.#woods.answerOne()
    } else if (what === 3) {
      this.#note('all pages')
      await this.#woods.answerRows()
    } else if (what === 4 && !this.#isKitThere) {
      this.#note('kit')
      this.#isKitThere = true
      this.#woods.kitComes()
    } else if (what === 5) {
      this.#note('back to the tab')
      this.#again()
    } else if (what === 6) {
      // The record goes; it may come back a page further on.
      const row = this.#rowOf(this.#cell())
      const order = [...this.#order]
      if (this.#away === null && row >= 0) {
        this.#away = order[row] ?? null
        order[row] = this.#spare
        this.#spare += 1
      } else if (this.#away !== null) {
        order[Math.min(TOTAL - 1, row + 100)] = this.#away
        this.#away = null
      }
      this.#note(this.#away === null ? 'it comes back' : 'its record goes')
      this.#orders.push(order)
      this.#again()
    } else if (what > 6) this.#list()
    this.#look()
  }
  #again(): void {
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }
  /** Another filter or order: some of the same trees, elsewhere. */
  #list(): void {
    const by = 1 + this.#roll(40)
    this.#note(`another list, ${String(by)} on`)
    const order = this.#order.map((_, row) => this.#order[(row + by) % TOTAL] ?? row)
    const orders = [order]
    this.#orders = orders
    this.#woods.listLater(TOTAL, (row) => orders.at(-1)?.[row] ?? row)
    scrollBy({})
  }

  /** Before that the focus is nowhere in the table. */
  async begin(): Promise<void> {
    await this.#click()
  }
  async step(): Promise<void> {
    const what = this.#roll(20)
    if (what < 11) await this.#type()
    else if (what < 14) await this.#click()
    else if (what < 16) {
      const top = this.#roll(TOTAL) * SPACING
      this.#note(`scroll to ${String(top)}`)
      scrollBy({ top })
      await this.#click()
    } else await this.#happens()
  }

  async finish(): Promise<void> {
    this.#note('the end')
    if (!this.#isKitThere) this.#woods.kitComes()
    await this.#woods.answerRows()
    this.#look()
    // Its row could not be read: what waits for it is seen, and asked about before the page is left.
    const open = `${box()?.value ?? ''} ${query('.grid-active').textContent}`
    press('Escape')
    await settle()
    await act(() => this.#woods.clock.pass(60_000))
    await settle()
    this.#check()
    const saved = this.#woods.sent.flatMap(({ changes }) => Object.values(changes) as unknown[])
    const listed = this.#woods.writes
      .seen()
      .problems.flatMap(({ cells }) => cells.map(({ text }) => text))
    for (const [i, token] of this.#tokens.entries()) {
      const { text, trees, column, said } = token
      const isOver = this.#tokens
        .slice(i + 1)
        .some(
          (later) =>
            later.column === column && later.trees().some((tree) => trees().includes(tree)),
        )
      const isKnown =
        saved.includes(text) ||
        token.isDropped ||
        isOver ||
        open.includes(text) ||
        listed.some((one) => one !== '' && text.startsWith(one)) ||
        said.some((one) => one.includes(text) || /“[^”]*M|Hiçbir hücrede|alınm/.test(one))
      if (!isKnown) this.#fail(`${text} is nowhere, and nothing was said`)
    }
  }
}

const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1)
const STEPS = 25

describe('typing goes whole to the cells it is for, or nowhere from where it was let go of', () => {
  it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
    const roll = dice(seed)
    const isKitThere = seed % 4 !== 0
    const order = Array.from({ length: TOTAL }, (_, row) => row)
    const woods = await openWoods({
      ...{ total: TOTAL, panel: { view: VIEW } },
      ...(isKitThere ? {} : { kitLater: true }),
    })
    resizeGrid({ width: 700 })
    const person = new Person(woods, roll, order, isKitThere)
    await person.begin()
    for (let i = 0; i < STEPS; i += 1) await person.step()
    await person.finish()
  })
})
