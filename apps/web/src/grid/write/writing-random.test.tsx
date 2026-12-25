import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { column as columnOf } from '../../test/grid-fixtures.ts'
// Loaded with the test: its first press need not wait for it.
import '../history/HistoryPanel.tsx'
import { page } from '../history/test-history.ts'
import {
  all,
  click,
  hand,
  press,
  query,
  resizeGrid,
  rowAt,
  scrollBy,
  setupGrid,
  type Hand,
} from '../test-support.tsx'
import { PAGE_ROWS } from '../pages.ts'
import type { GridView } from '../types.ts'
import {
  box,
  openWoods,
  settle,
  typeInto,
  WOODS,
  type Woods,
  type WoodsOptions,
} from './test-table.tsx'

// One rule holds whatever happens meanwhile (decision 0024, section 1): what is typed after a cell was chosen
// goes whole into the cells it was typed for; or, from where it is let go of, none of it goes anywhere until the
// person chooses a cell again, and they are told. Here somebody types codes that are all different while pages
// come, lists change, records go and come back and others are added above them, also while the button is down and
// while the person looks elsewhere: with the keys, the mouse, a pen and a finger, in cells with a text and in one
// that names a record. A code that is saved or looked up in part, in another record, or not at all without a word,
// breaks the rule. So does a cell they are in and have not chosen: one that comes back, that has become another
// record, that they were in before a press, or that has let go of what they typed.

setupGrid()
installDialogDouble()
beforeEach(() => {
  // The list of a cell is asked for when the typing has stopped.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})
vi.setConfig({ testTimeout: 30_000 })

const TOTAL = 300
const KEPT: ReadonlySet<string> = new Set(['tree_no', 'note', 'last'])
/** The number of the tree and three cells to write in; the last names a guard. */
const VIEW: GridView = {
  ...WOODS,
  columns: [
    ...WOODS.columns
      .filter(({ path }) => KEPT.has(path))
      .map(({ write, ...column }) =>
        column.path === 'tree_no' || write === undefined ? column : { ...column, write },
      ),
    columnOf('guard', 'Bekçi', 'link', { write: { field: 'guard', required: false, link: true } }),
  ],
}
const NOTE = 1
const LAST = 2
const GUARD = 3
const FIELD = ['', 'note', 'last', 'guard'] as const
const SPACING = 28
/** So many cells wait at most (typing.ts); what is typed behind them is not taken. */
const MOST_CELLS = 21
/** The number is written by nobody. In these trees nobody may write a note: it is known once they are read. */
const isLocked = (tree: number | null, column: number): boolean =>
  column === 0 || (column === NOTE && tree !== null && tree % 3 === 1)
const writable = (tree: number): readonly string[] =>
  isLocked(tree, NOTE) ? ['last', 'guard'] : ['note', 'last', 'guard']

/** There is a guard for every text, also for half of one: whoever looks that up writes a wrong one. */
const guard = (text: string): { readonly id: string; readonly label: string } => ({
  id: `guard ${text}`,
  label: text,
})
/** The text that was typed for what was sent. */
const textOf = (value: unknown): unknown =>
  typeof value === 'object' && value !== null && 'id' in value
    ? String(value.id).slice('guard '.length)
    : value
/** What the cells of names ask; answered when the test says so. */
class Names {
  readonly texts: string[] = []
  #held: (() => void)[] = []
  readonly client: NonNullable<WoodsOptions['names']> = {
    resolve: (_project, _type, { resolve: asked }) => {
      this.texts.push(...asked.map(({ text }) => text))
      return new Promise((done) => {
        this.#held.push(() => {
          const resolved = asked.map(({ text }) => ({ id: guard(text).id }))
          done({ ok: true, data: { resolved, stamp: '' } })
        })
      })
    },
    options: (_project, _type, asked) => {
      const search = 'search' in asked ? asked.search : ''
      const options = search === '' ? [] : [guard(search)]
      return Promise.resolve({ ok: true, data: { options, hasMore: false, stamp: '' } })
    },
  }
  async answer(): Promise<void> {
    while (this.#held.length > 0) {
      for (const done of this.#held.splice(0)) done()
      await settle()
    }
  }
}
const applied: WoodsOptions['applied'] = (changes) =>
  Object.fromEntries(
    Object.entries(changes).map(([field, value]: [string, unknown]) => {
      if (field !== 'guard') return [field, value]
      const text = String(textOf(value))
      const one = { ...guard(text), link: `link ${text}`, key: text, values: {} }
      return [field, { items: [one], hasHidden: false }]
    }),
  )
const sheet = (): HTMLDialogElement | null => document.querySelector('dialog.edit-sheet')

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
  readonly row: number
  readonly column: number
  /** Where Enter leads back to. */
  readonly run: number
  /** The tree there, once it is known. */
  readonly tree: number | null
  /**
   * Before that: so many rows from this one, the nearest they saw; `other` stood on the far side of it. Null: none
   * was on screen.
   */
  readonly from: {
    readonly tree: number
    readonly by: number
    readonly other: number | null
  } | null
  /** Or this place of the list it was chosen in, as that was numbered in one of its first `known` states. */
  readonly at: {
    readonly orders: readonly number[][]
    readonly row: number
    readonly known: number
  }
}

interface Waiting {
  readonly rows: number
  readonly cells: number
  /** What was typed for each of the cells before the last, and by how many rows it leads on. */
  readonly ways: readonly { readonly text: string; readonly by: number }[]
}
const FIRST: Waiting = { rows: 0, cells: 0, ways: [] }

function dice(seed: number): (sides: number) => number {
  let state = seed * Number(process.env['WRITING_DICE'] ?? 7919) + 17
  return (sides) => {
    state = (state * 48_271) % 2_147_483_647
    return state % sides
  }
}

class Person {
  readonly #woods: Woods
  readonly #roll: (sides: number) => number
  /** Of its own: what else happens does not hang on whether anything was undone. */
  readonly #rollUndo: (sides: number) => number
  readonly #tokens: Token[] = []
  readonly #trail: string[] = []
  /** Which tree stands where, in every state this list has had; another list has its own. */
  #orders: number[][]
  /** The same of all lists. */
  readonly #everyOrder: number[][]
  /** Where what they type goes; null: they have been put out of their cell, and chose none since. */
  #place: Place | null = null
  /**
   * The letters wait: the cell on screen is the first of them, not the one they are in by now. That is `rows` below
   * it, and `cells` further on.
   */
  #waits: Waiting | null = null
  /** Where they stood last. */
  #column = LAST
  /** How many trees were added above, less those that have gone from there, by the state of the list. */
  readonly #added = new WeakMap<readonly number[], number>()
  /** The button is down: which cell comes of it is seen when it is up. */
  #isDown = false
  /** What was said when they chose their cell, of others before it. */
  #before = ''
  #spare = TOTAL
  #away: number | null = null
  #isKitThere: boolean
  readonly #names: Names

  constructor(
    woods: Woods,
    names: Names,
    roll: (sides: number) => number,
    rollUndo: (sides: number) => number,
    order: number[],
    isKitThere: boolean,
  ) {
    this.#woods = woods
    this.#names = names
    this.#roll = roll
    this.#rollUndo = rollUndo
    this.#orders = [order]
    this.#everyOrder = [order]
    this.#isKitThere = isKitThere
  }

  get #order(): number[] {
    return this.#orders.at(-1) ?? []
  }
  #note(what: string): void {
    this.#trail.push(what)
  }
  #fail(what: string): never {
    const now = `${this.#cell()?.outerHTML.slice(0, 400) ?? 'no cell'} | ${String(box()?.value)} | ${this.#said()} | ${document.activeElement?.className ?? ''}`
    throw new Error(`${what}\n  ${this.#trail.slice(-40).join('\n  ')}\n${now}`)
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

  /** The trees it may be. */
  #treesOf({ tree, from, at }: Place): readonly number[] {
    if (tree !== null) return [tree]
    if (from === null) return this.#standAt(at)
    // Wherever it has gone by itself, what stands beside it there is not what they have chosen.
    const { by, other } = from
    return this.#everyOrder
      .map((order) => [order, order.indexOf(from.tree)] as const)
      .filter(([order, row]) => other === null || order[row - Math.sign(by)] === other)
      .flatMap(([order, row]) => (row < 0 ? [] : (order[row + by] ?? [])))
  }
  /** What was added above by then may have moved the rows on that are read, or not: those before them stay. */
  #standAt({ orders, row, known }: Place['at']): readonly number[] {
    const added = orders.map((order) => this.#added.get(order) ?? 0)
    return orders.flatMap((order, i) =>
      added.slice(0, known).map((before) => order[row + (added[i] ?? 0) - before] ?? -1),
    )
  }
  /** The one so many rows on. */
  #beside(place: Place, by: number): Place {
    const { row, tree, from, at } = place
    return {
      ...{ ...place, row: row + by, tree: null, column: place.run },
      from:
        tree !== null
          ? { tree, by, other: this.#otherOf(tree, row, by) }
          : from === null || from.by + by === 0
            ? null
            : { ...from, by: from.by + by },
      at: { ...at, row: at.row + by },
    }
  }
  #placeAt(row: number, column: number): Place {
    const at = { orders: this.#orders, row, known: this.#orders.length }
    const tree = this.#treeIn(row)
    return { row, column, run: column, tree, from: tree === null ? this.#nearest(row) : null, at }
  }
  /** On the far side of it; null also where others have put one between them, which the table does not show. */
  #otherOf(tree: number, row: number, by: number): number | null {
    const way = Math.sign(by)
    const other = this.#treeIn(row - way)
    const isBeside = this.#everyOrder.some((order) => {
      const at = order.indexOf(tree)
      return at >= 0 && order[at - way] === other
    })
    return isBeside ? other : null
  }
  /** Of a row that is on its way: the nearest one that is there. */
  #nearest(row: number): Place['from'] {
    const drawn = all('.grid-body > [data-row]').map((one) => this.#rowOf(one))
    // The one they stood in is drawn alone, where it was in a list of before.
    const isRead = (one: number): boolean => this.#treeIn(one) !== null
    const read = drawn.filter((one) => isRead(one) && (isRead(one - 1) || isRead(one + 1)))
    const near = read.toSorted((a, b) => Math.abs(a - row) - Math.abs(b - row))[0]
    const tree = near === undefined ? null : this.#treeIn(near)
    if (near === undefined || tree === null) return null
    const by = row - near
    return { tree, by, other: this.#otherOf(tree, near, by) }
  }
  /** What was typed for the cell they are in, or behind it, is said to be nowhere. */
  #isLetGo(): boolean {
    const texts = all('.grid-lost').flatMap(
      ({ textContent }) => textContent.match(/“[^”]*”/g) ?? [],
    )
    return texts.some((text) => !this.#before.includes(text))
  }

  /** Looks at the screen after anything has happened. */
  #look(): void {
    const said = this.#said()
    for (const token of this.#tokens) if (said !== '') token.said.push(said)
    this.#check()
    if (this.#isDown) return
    const cell = this.#cell()
    if (cell !== null && this.#place === null)
      this.#fail(`in row ${String(this.#rowOf(cell))}, and has not chosen it`)
    if (cell !== null && this.#isLetGo())
      this.#fail(`still in row ${String(this.#rowOf(cell))}, and what was typed is let go of`)
    if (cell === null && this.#place !== null) {
      this.#note('  out of the cell')
      this.#place = null
    }
    // Once its row and what writing takes are there it waits no more; it may be closed to them.
    const isThere = this.#isKitThere && this.#treeIn(this.#rowOf(cell)) !== null
    if (box() !== null || isThere) this.#waits = null
    this.#written()
    if (this.#place !== null && cell !== null) this.#stand(this.#place, cell)
    for (const token of this.#tokens)
      if (!token.isDone && this.#place === null) token.isBroken = true
  }
  /** Where they are by the screen; which tree that is must be what they chose. */
  #stand(place: Place, cell: HTMLElement): void {
    const row = this.#rowOf(cell) + (this.#waits?.rows ?? 0)
    const drawn = this.#waits === null ? cell.getAttribute('data-column') : null
    const tree = this.#waits === null ? this.#treeIn(row) : null
    // With no row near it is what comes there: what they typed before is in none (#check).
    const isAnyone = place.tree === null && place.from === null
    if (tree !== null && !isAnyone && !this.#treesOf(place).includes(tree))
      this.#fail(`in tree ${String(tree)}, and has chosen ${this.#treesOf(place).join()}`)
    const column = Number(drawn ?? place.column)
    this.#place = { ...place, row, column, tree: tree ?? place.tree }
    this.#column = column
  }
  /** The code at the end of a text: a finger opens a cell with what stands there, and that is changed. */
  #last(text: unknown): Token | undefined {
    const codes =
      typeof text === 'string' ? (/^(?:M\d+Z)+$/.exec(text)?.[0].match(/M\d+Z/g) ?? []) : []
    const tokens = codes.map((code) => this.#tokens.find((one) => one.text === code))
    const last = tokens.at(-1)
    return tokens.every((one) => one?.column === last?.column) ? last : undefined
  }
  #check(): void {
    for (const asked of this.#names.texts) {
      const token = this.#last(asked)
      if (token?.column !== GUARD) this.#fail(`${asked} was looked up: nobody typed that there`)
      if (token.isBroken) this.#fail(`${asked} was looked up: they stood in no cell`)
    }
    for (const { record, changes } of this.#woods.sent) {
      const tree = Number(record.slice('tree-'.length))
      for (const [field, sent] of Object.entries(changes)) {
        const value = textOf(sent)
        const token = this.#last(value)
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
      // Also when the same letter was written over.
      box()?.setSelectionRange((from ?? 0) + 1, (from ?? 0) + 1)
    } else press(key, held)
    const now = this.#said()
    if (key.length === 1 && before.some((text) => text.includes('“') && !now.includes(text)))
      this.#fail(`no longer said after another letter: ${before.join()}`)
  }

  /** `isFast`: nothing happens meanwhile, and Enter leads on, or what `way` says. */
  async #type(isFast = false, way = 9): Promise<void> {
    const text = `M${String(this.#tokens.length + 1).padStart(3, '0')}Z`
    const at = this.#place
    const isFull = (this.#waits?.cells ?? 0) >= MOST_CELLS
    const token: Token = {
      ...{ text, column: at?.column ?? 0, said: [] },
      trees: () => (at === null ? [] : this.#treesOf(at)),
      ...{ isBroken: at === null || isFull, isDone: false, isDropped: false },
    }
    this.#tokens.push(token)
    this.#note(
      `${text} for ${at === null ? 'no cell' : `row ${String(at.row)} (${token.trees().join()})`}`,
    )
    if (isLocked(at?.tree ?? null, token.column)) {
      this.#key('M')
      if (box() !== null) this.#fail('a cell that is closed has opened')
      ;[token.isBroken, token.isDone, token.isDropped] = [true, true, true]
      this.#look()
      return
    }
    const pause = !isFast && this.#roll(2) === 0 ? 1 + this.#roll(4) : -1
    for (const [i, letter] of Array.from(text).entries()) {
      if (i === pause) await this.#happens()
      this.#key(letter)
      if (box() === null && this.#place !== null) this.#waits ??= FIRST
      this.#look()
    }
    await this.#end(token, isFast ? way : this.#roll(11))
  }
  /** A column is filled in while its first row is on its way: sometimes more than there is room for. */
  async #run(): Promise<void> {
    if (sheet() !== null) return
    if (this.#waits === null) {
      // Of this list only the beginning is there.
      this.#list()
      await this.#woods.answerOne()
      this.#look()
      this.#scroll()
      await this.#click()
    }
    const cells = this.#roll(3) === 0 ? MOST_CELLS + 2 : 1 + this.#roll(3)
    for (let i = 0; i < cells && (i === 0 || this.#waits !== null); i += 1) await this.#type(true)
    await this.#woods.answerRows()
    this.#look()
  }

  async #end(token: Token, asked: number): Promise<void> {
    // There is room for nothing more: every key is passed over, and only letters are said to be.
    const way = (this.#waits?.cells ?? 0) >= MOST_CELLS && asked !== 2 ? 9 : asked
    const place = this.#place
    if (sheet() !== null && way < 6) this.#inSheet(token)
    else if (place?.column === GUARD && box() !== null && way > 0 && way < 5) {
      await this.#choose(token.text, way === 1)
      this.#chose(place)
    } else if (way === 10 && this.#waits !== null) {
      // Nobody can say what comes of it: all of it is let go of.
      this.#note('Delete')
      this.#waits = null
      this.#key('Delete')
      if (place !== null && this.#cell() !== null) this.#fail('still in the cell after Delete')
    } else if (way === 0) {
      this.#note('Escape')
      token.isDropped = true
      if (this.#waits?.cells === 0) this.#waits = null
      this.#key('Escape')
    } else if (way === 1 && place?.row === TOTAL - 1) {
      token.isDone = true
      await this.#click()
    } else if (way === 1) {
      const waited = this.#waits !== null
      this.#note('ArrowDown')
      if (place !== null) this.#place = { ...place, run: place.column }
      this.#waits = null
      this.#key('ArrowDown')
      // It is changed and not written over: an arrow stays in the text.
      if (box()?.value.includes(token.text) === true) this.#key('Enter')
      this.#chose(waited ? null : place)
    } else if (way === 2) {
      token.isDone = true
      await this.#click()
    } else if (way === 3 && place !== null && place.column !== GUARD) {
      this.#note('Tab')
      this.#place = { ...place, column: place.column + 1 }
      this.#further(0)
      this.#key('Tab')
    } else {
      // Under the last one there may be a new row (new-rows-random.test.tsx).
      const isLast = place?.row === TOTAL - 1 && document.querySelector('.write-problems') !== null
      const isUp = isLast || (way === 4 && (place?.row ?? 0) > 1)
      this.#note(isUp ? 'Shift+Enter' : 'Enter')
      if (place !== null && (isUp || place.row < TOTAL - 1))
        this.#place = this.#beside(place, isUp ? -1 : 1)
      this.#further(isUp ? -1 : 1)
      this.#key('Enter', { shiftKey: isUp })
    }
    token.isDone = true
    this.#look()
  }

  #further(rows: number): void {
    const waits = this.#waits
    if (waits === null) return
    this.#waits = {
      ...{ rows: waits.rows + rows, cells: waits.cells + 1 },
      ways: [...waits.ways, { text: this.#tokens.at(-1)?.text ?? '', by: rows }],
    }
  }
  /** The first of the cells that waited may have been written: the one on screen is further on then. */
  #written(): void {
    const waits = this.#waits
    if (waits === null) return
    const shown = query('.grid-active').textContent
    const texts = [...waits.ways.map(({ text }) => text), this.#tokens.at(-1)?.text ?? '']
    const first = texts.findIndex((text) => shown.includes(text))
    const done = waits.ways.slice(0, Math.max(0, first))
    // Once there was no room, nothing more is taken until all of them are written.
    const cells = waits.cells < MOST_CELLS ? waits.cells - done.length : waits.cells
    const rows = waits.rows - done.reduce((sum, { by }) => sum + by, 0)
    this.#waits = { rows, cells, ways: waits.ways.slice(done.length) }
  }

  /** One of the buttons of the sheet, or beside it. */
  #inSheet(token: Token): void {
    const names = ['Kaydet', 'Sonraki hücre', 'Vazgeç', 'Kaydet']
    const name = names[this.#roll(names.length + 1)]
    this.#note(name ?? 'beside the sheet')
    if (name === 'Vazgeç') token.isDropped = true
    const buttons = [...(sheet()?.querySelectorAll('button') ?? [])]
    const button = buttons.find((one) => [one.ariaLabel, one.textContent].includes(name ?? ''))
    click(button ?? sheet() ?? document.body)
  }
  /** From the list, once it shows what was typed; before that Enter looks it up. */
  async #choose(text: string, isPressed: boolean): Promise<void> {
    act(() => {
      vi.advanceTimersByTime(200)
    })
    await settle()
    const options = [...document.querySelectorAll('.cell-list li')]
    const own = options.find((one) => one.querySelector('b')?.textContent.endsWith(text))
    this.#note(own === undefined ? 'Enter' : isPressed ? 'its option' : 'ArrowDown, Enter')
    if (own !== undefined && isPressed) {
      click(own)
      return
    }
    if (own !== undefined) this.#key('ArrowDown')
    this.#key('Enter')
  }

  /** They have chosen a cell: what the screen shows is where they are. */
  #chose(before: Place | null = null): void {
    const cell = this.#cell()
    if (cell === null) return
    const run = this.#place?.run
    const next = this.#placeAt(this.#rowOf(cell), Number(cell.dataset['column'] ?? this.#column))
    // On its way: the one after that where they were.
    const isOn = before !== null && next.tree === null && next.row !== before.row
    this.#place = isOn ? { ...this.#beside(before, 1), row: next.row } : next
    if (run !== undefined && box() !== null) this.#place = { ...this.#place, run }
    this.#before = this.#said()
  }

  /**
   * As a browser does it: the press takes the focus from an open box; the hand may slide, or select a text; things
   * happen before the button is up; and the click is told of where the press and the release have met.
   */
  async #press(
    row: number,
    column: number,
    by: NonNullable<Hand['by']>,
    isPlain = false,
  ): Promise<void> {
    const target = (): Element =>
      rowAt(row)?.querySelector(`[data-column="${String(column)}"]`) ??
      rowAt(row) ??
      query('.grid-body')
    const heading = query(`[role="columnheader"][data-column="${String(column)}"]`)
    const { left, width } = heading.style
    const frozen = heading.closest<HTMLElement>('.grid-head-rest')?.style.left ?? '0'
    const x = parseInt(frozen) + parseInt(left) + parseInt(width) / 2
    const place = this.#placeAt(row, column)
    if (by === 'mouse') this.#column = column
    const pressed = target()
    window.getSelection()?.removeAllRanges()
    this.#isDown = true
    hand('pointerdown', pressed, { by, x })
    if (box() !== null)
      act(() => {
        query('[role="grid"]').focus()
      })
    const isHeld = !isPlain && this.#roll(by === 'mouse' ? 4 : 2) === 0
    if (isHeld) await this.#happens()
    if (isHeld && this.#roll(2) === 0) {
      await this.#one(8 + this.#roll(3))
      await this.#woods.answerRows()
      // What is let go of now is said until they have chosen the other cell.
      this.#look()
    }
    // 0: not at all; 1: over a letter; 2: over a text; 3: to another cell; 4: the browser makes something else of it.
    const slide = isPlain
      ? 0
      : by === 'mouse'
        ? Math.max(0, this.#roll(10) - 5)
        : this.#roll(6) === 0
          ? 4
          : 0
    if (by !== 'mouse' && slide === 4) {
      // It has moved the table: they are where they were.
      this.#note('  moves the table')
      hand('pointercancel', target(), { by, x })
      this.#isDown = false
      this.#look()
      return
    }
    this.#note(
      `  up${isHeld ? ' later' : ''}${['', ', slid', ', a text', ', elsewhere', ', cancelled'][slide] ?? ''}`,
    )
    if (by === 'mouse' && (slide === 1 || slide === 2))
      window.getSelection()?.selectAllChildren(query('.grid-frozen'))
    const over = slide === 3 ? query('.grid-head') : target()
    const how = { by, x: x + ([0, 2, 30, 30][slide] ?? 0) }
    hand(slide === 4 ? 'pointercancel' : 'pointerup', over, how)
    const isMet = pressed.isConnected && over === pressed
    if (slide !== 4)
      hand('click', by === 'touch' ? target() : isMet ? over : query('.grid-body'), how)
    this.#isDown = false
    this.#waits = null
    this.#before = this.#said()
    const cell = this.#cell()
    // Pressed once more with a finger it is to be opened: not where nothing is known of the row.
    const isFar = by === 'touch' && this.#said().includes('daha hazır değil')
    if (cell === null && !isHeld && slide < 2 && !isFar) this.#fail('the press has led nowhere')
    if (cell !== null && slide > 1) this.#fail('they are in a cell, and have chosen none')
    this.#place = cell === null ? null : place
    this.#look()
    const now = this.#place
    if (now !== null && now.column !== column) this.#fail('the press has led to another column')
    if (now?.tree === null && now.row !== row) this.#fail('the press has led to another row')
  }
  async #click(): Promise<void> {
    // Nothing beside it can be pressed while it is there.
    const open = sheet()
    if (open !== null) click(open)
    const rows = [
      ...query('.grid-body').querySelectorAll<HTMLElement>(':scope > [data-row]:not(.is-new)'),
    ]
    const element = rows.filter((one) => !one.contains(box()))[this.#roll(rows.length - 1)]
    if (element === undefined) return
    const column = NOTE + this.#roll(3)
    const row = this.#rowOf(element)
    const by = (['mouse', 'mouse', 'mouse', 'pen', 'touch'] as const)[this.#roll(5)] ?? 'mouse'
    const isLoading = element.classList.contains('is-coming')
    this.#note(`${by} on ${isLoading ? 'loading ' : ''}row ${String(row)}, ${FIELD[column] ?? ''}`)
    await this.#press(row, column, by)
    // Once more: the sheet, or it is to be there when the row is.
    const isIn = this.#rowOf(this.#cell()) === row
    if (by === 'touch' && isIn && this.#roll(3) > 0) await this.#press(row, column, by)
    await settle()
    this.#look()
  }

  /** From the list of what was not saved, to one of its cells; the text there is written over. */
  async #go(): Promise<void> {
    const open = sheet()
    if (open !== null) click(open)
    const status = all('.write-problems')[0]
    if (status === undefined) return
    if (status.getAttribute('aria-expanded') !== 'true') click(status)
    const ways = all('.problem-actions button').filter(
      (one) =>
        one.textContent === 'Hücreye git' &&
        one.closest('.problem-line')?.textContent.startsWith('Yeni satır') !== true,
    )
    const way = ways[this.#roll(Math.max(1, ways.length))]
    if (way === undefined) return
    this.#note(`the way to ${way.closest('.problem-line')?.textContent ?? ''}`)
    click(way)
    this.#waits = null
    if (box() === null && this.#cell() !== null)
      this.#fail('on the way to another cell, and still in one')
    this.#chose()
    if (box() === null) press('Escape')
    else box()?.select()
    this.#before = this.#said()
    await settle()
    this.#look()
  }

  /** To another field and back, as with Tab: what waits is let go of. */
  async #goElsewhere(): Promise<void> {
    if (sheet() !== null) return
    this.#note('elsewhere')
    const isLoose = this.#waits !== null
    act(() => {
      query('#before').focus()
    })
    this.#waits = null
    if (isLoose && this.#cell() !== null) this.#fail('still in the cell that waited')
    this.#look()
    await this.#happens()
    act(() => {
      ;(this.#cell() ?? query('[role="grid"]')).focus()
    })
    this.#look()
  }

  /**
   * The history of the row they are in, from the line under the table or from the sheet, and back: what stood in an
   * open cell is written, what waited is let go of, and they are in the cell they were in, if that is still there.
   */
  async #history(): Promise<void> {
    const named = (all_: Iterable<HTMLElement>, name: string): HTMLElement | undefined =>
      [...all_].find((one) => [one.ariaLabel, one.textContent].includes(name))
    const from = sheet()?.querySelectorAll('button') ?? all('.grid-status button')
    const button = named(from, 'Geçmiş')
    if (button === undefined) return
    this.#note(sheet() === null ? 'the history' : 'the history, from the sheet')
    const isLoose = this.#waits !== null
    click(button)
    await settle()
    const panel = document.querySelector<HTMLElement>('dialog.is-aside[open]')
    if (panel?.contains(document.activeElement) !== true) this.#fail('the history has not opened')
    this.#waits = null
    if (box() !== null) this.#fail('the cell is still open under the history')
    if (isLoose && this.#cell() !== null) this.#fail('still in the cell that waited')
    this.#look()
    await this.#happens()
    click(named(panel.querySelectorAll('button'), 'Geçmişi kapat') ?? document.body)
    const back = this.#cell() ?? query('[role="grid"]')
    if (document.activeElement !== back) this.#fail('the history has not led them back')
    this.#look()
  }

  /**
   * "Undo" or "Redo" (decision 0029), with the keys or with a button: they stay in the cell they are in, whichever has
   * changed, and what they type next is for that one. What was not sent yet may be taken back by it.
   */
  async #undo(): Promise<void> {
    const way = this.#rollUndo(3) === 0 ? 'Yinele' : 'Geri al'
    const isByKey = sheet() !== null || this.#rollUndo(2) === 0
    const button = all('.undo-button').find((one) => one.textContent === way)
    if (!isByKey && button === undefined) return
    this.#note(`${way}${isByKey ? ', by key' : ''}`)
    const [row, column] = [this.#rowOf(this.#cell()), this.#cell()?.getAttribute('data-column')]
    if (way === 'Geri al') {
      const sent = JSON.stringify(this.#woods.sent)
      for (const token of this.#tokens) if (!sent.includes(token.text)) token.isDropped = true
    }
    const isWaiting = this.#waits !== null
    if (isByKey) press(way === 'Geri al' ? 'z' : 'y', { ctrlKey: true })
    else click(button ?? document.body)
    const now = this.#cell()
    if (this.#rowOf(now) !== row || now?.getAttribute('data-column') !== column)
      this.#fail('an undoing has moved them')
    if (!isWaiting && box() !== null && this.#rollUndo(4) === 0) this.#fail('the box is still open')
    this.#look()
    if (this.#rollUndo(2) === 0) await settle()
    this.#look()
  }

  /** What nobody in the table has asked for. */
  async #happens(): Promise<void> {
    const wasOpen = box() !== null
    if (this.#roll(3) === 0) await this.#names.answer()
    await this.#one(this.#roll(12))
    await settle()
    if (wasOpen && box() === null && this.#cell() !== null)
      this.#fail('the box was closed under them, and they are still in the cell')
    this.#look()
  }
  async #one(what: number): Promise<void> {
    if (what < 3) {
      this.#note('one page')
      await this.#woods.answerOne()
    } else if (what === 3) {
      this.#note('all pages')
      await this.#woods.answerRows()
    } else if (what === 4) {
      this.#note(this.#isKitThere ? 'kit goes' : 'kit')
      if (this.#isKitThere) this.#woods.kitGoes()
      else this.#woods.kitComes()
      this.#isKitThere = !this.#isKitThere
    } else if (what === 5) {
      this.#note('back to the tab')
      this.#again()
    } else if (what === 6 || what === 7) this.#replace()
    else if (what === 8) {
      this.#above()
      this.#again()
    } else if (what === 11) this.#carry()
    else this.#list()
  }
  /** At the server; the table is not told. */
  #above(): void {
    const more = Array.from({ length: 1 + this.#roll(5) }, () => (this.#spare += 1))
    const isLess = this.#roll(3) === 0
    this.#note(`${String(more.length)} trees above ${isLess ? 'go' : 'come'}`)
    if (isLess) this.#change([...this.#order.slice(more.length), ...more], -more.length)
    else this.#change([...more, ...this.#order].slice(0, TOTAL), more.length)
  }
  /** By what somebody else has written into it the tree they count from stands elsewhere in the order, or theirs does. */
  #carry(): void {
    const { tree = null, from = null } = this.#place ?? {}
    const order = [...this.#order]
    const row = order.indexOf(tree ?? from?.tree ?? -1)
    if (row < 0) return
    const by = (1 + this.#roll(90)) * (this.#roll(2) === 0 ? 1 : -1)
    const to = Math.min(TOTAL - 1, Math.max(0, row + by))
    this.#note(`tree ${String(order[row])} goes from ${String(row)} to ${String(to)}`)
    order.splice(to, 0, ...order.splice(row, 1))
    this.#change(order)
  }
  /** The record goes; it may come back a page further on. */
  #replace(): void {
    const row = this.#rowOf(this.#cell())
    const order = [...this.#order]
    if (this.#away === null && row >= 0) {
      this.#away = order[row] ?? null
      order[row] = this.#spare += 1
    } else if (this.#away !== null) {
      order[Math.min(TOTAL - 1, Math.max(row, 0) + 100)] = this.#away
      this.#away = null
    }
    this.#note(this.#away === null ? 'it comes back' : 'its record goes')
    this.#change(order)
    this.#again()
  }
  #change(order: number[], added = 0): void {
    this.#added.set(order, (this.#added.get(this.#order) ?? 0) + added)
    this.#orders.push(order)
    this.#everyOrder.push(order)
  }
  #again(): void {
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }
  /** Another filter or order: some of the same trees, elsewhere. */
  #list(): void {
    // Now and then so far that none of those on screen has been read in it.
    const by = 1 + (this.#roll(3) === 0 ? 100 + this.#roll(100) : this.#roll(40))
    this.#note(`another list, ${String(by)} on`)
    const order = this.#order.map((_, row) => this.#order[(row + by) % TOTAL] ?? row)
    const orders = [order]
    this.#orders = orders
    this.#everyOrder.push(order)
    this.#woods.listLater(TOTAL, (row) => orders.at(-1)?.[row] ?? row)
    scrollBy({})
  }

  /** Before that the focus is nowhere in the table. */
  async begin(): Promise<void> {
    await this.#press(2, NOTE + 1, 'mouse', true)
  }
  async step(): Promise<void> {
    if (this.#rollUndo(8) === 0) await this.#undo()
    const what = this.#roll(34)
    if (what > 32) await this.#fromUnder()
    else if (what > 29) await this.#overTheEdge()
    else if (what > 27) await this.#history()
    else if (what === 20) await this.#go()
    else if (what === 21) await this.#goElsewhere()
    else if (what > 24) await this.#run()
    else if (what > 21) await this.#lookAway()
    else if (what < 11) await this.#type()
    else if (what < 14) await this.#click()
    else if (what < 16) {
      this.#scroll()
      await this.#click()
    } else await this.#happens()
  }
  #scroll(): void {
    const top = this.#roll(TOTAL) * SPACING
    this.#note(`scroll to ${String(top)}`)
    scrollBy({ top })
  }
  /**
   * From the last row that is read, or the first, to the one beside it, which is on its way; the list changes over
   * them before that comes. What they type is for the one that stands beside theirs, wherever that is by then.
   */
  async #overTheEdge(): Promise<void> {
    if (sheet() !== null) return
    const isUp = this.#roll(2) === 0
    const height = parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
    this.#list()
    if (isUp) await this.#woods.answerRows()
    else await this.#woods.answerOne()
    this.#look()
    scrollBy({ top: (isUp ? 2 * PAGE_ROWS : PAGE_ROWS - 5) * height })
    if (isUp) {
      // Read again: only what is in sight stays.
      this.#again()
      await this.#woods.answerRows()
    }
    this.#look()
    const [row, column] = [isUp ? 2 * PAGE_ROWS : PAGE_ROWS - 1, NOTE + this.#roll(3)]
    const beside = row + (isUp ? -1 : 1)
    this.#note(`the edge: row ${String(row)}, ${FIELD[column] ?? ''}`)
    // Another page may have been on its way before.
    if (this.#treeIn(row) === null || this.#treeIn(beside) !== null) return
    await this.#press(row, column, 'mouse', true)
    const how = this.#roll(4)
    if (how === 0) await this.#type(true, isUp ? 4 : 9)
    else if (how === 1) {
      // With the hand: that one, or one some rows on.
      const to = beside + (isUp ? -1 : 1) * this.#roll(4)
      this.#note(`mouse on loading row ${String(to)}`)
      await this.#press(to, column, 'mouse', true)
    } else {
      this.#note(isUp ? 'ArrowUp' : 'ArrowDown')
      if (this.#place !== null) this.#place = this.#beside(this.#place, isUp ? -1 : 1)
      this.#key(isUp ? 'ArrowUp' : 'ArrowDown')
      this.#look()
    }
    if (this.#roll(4) > 0) this.#above()
    if (this.#roll(3) === 0) this.#carry()
    if (this.#roll(4) === 0) this.#again()
    this.#look()
    await this.#type(true)
    await this.#woods.answerRows()
    this.#look()
    await this.#type(true)
  }
  /** From the new row under the list up into its last one, which is on its way. */
  async #fromUnder(): Promise<void> {
    if (sheet() !== null || document.querySelector('.write-problems') === null) return
    this.#list()
    await this.#woods.answerOne()
    this.#look()
    scrollBy({ top: parseFloat(query('.grid-body').style.height) })
    const cell = all(`.grid-row.is-new [data-column="${String(LAST)}"]`)[0]
    if (cell === undefined) return
    this.#note('the new row, and up from it')
    this.#waits = null
    click(cell)
    this.#place = null
    this.#key('ArrowUp')
    this.#chose()
    this.#look()
    if (this.#roll(4) > 0) this.#above()
    await this.#type(true)
    await this.#woods.answerRows()
    this.#look()
    await this.#type(true)
  }
  /** They stay in their cell, and type on in it when the list has been read again. */
  async #lookAway(): Promise<void> {
    if (sheet() !== null) return
    // Nothing was written in this list yet: until then every row stays where it is.
    this.#list()
    await this.#woods.answerRows()
    this.#look()
    await this.#click()
    await this.#woods.answerRows()
    this.#scroll()
    await this.#woods.answerRows()
    this.#look()
    await this.#one(8)
    if (this.#roll(2) === 0) await this.#woods.answerOne()
    this.#look()
    await this.#type(true)
    await this.#type(true)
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
    await this.#names.answer()
    await act(() => this.#woods.clock.pass(60_000))
    await this.#names.answer()
    await settle()
    this.#check()
    const saved = this.#woods.sent.flatMap(({ changes }) => Object.values(changes).map(textOf))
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
        saved.some((one) => typeof one === 'string' && one.includes(text)) ||
        token.isDropped ||
        isOver ||
        open.includes(text) ||
        listed.some((one) => one !== '' && (text.startsWith(one) || one.includes(text))) ||
        said.some((one) => one.includes(text) || /“[^”]*M|Hiçbir hücrede|alınm/.test(one))
      if (!isKnown) this.#fail(`${text} is nowhere, and nothing was said`)
    }
  }
}

/** More of them, from another one on and with other dice: WRITING_SEEDS=90 WRITING_FROM=400 WRITING_DICE=611953. */
const SEEDS = Array.from(
  { length: Number(process.env['WRITING_SEEDS'] ?? 24) },
  (_, i) => Number(process.env['WRITING_FROM'] ?? 1) + i,
)
const STEPS = 25
const NEW = 'only here'

describe('typing goes whole to the cells it is for, or nowhere from where it was let go of', () => {
  it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
    const roll = dice(seed)
    const isKitThere = seed % 4 !== 0
    const order = Array.from({ length: TOTAL }, (_, row) => row)
    const names = new Names()
    // Of the last ones: under the list stands a new row that cannot be saved, and moves with every change of it.
    const hasNewRow = seed > 16 && isKitThere
    const create = { label: {}, carry: [], preset: [] }
    const woods = await openWoods({
      ...{ total: TOTAL, names: names.client, applied, writable },
      ...{ view: hasNewRow ? { ...VIEW, create } : VIEW },
      refusesNew: () => ({ code: 'key_taken' }),
      ...(isKitThere ? {} : { kitLater: true }),
      panel: {
        history: {
          ask: () => Promise.resolve({ kind: 'page', page: page([]) }),
          timeZone: 'UTC',
        },
      },
    })
    resizeGrid({ width: 1_000 })
    if (hasNewRow) {
      click(all('button').find((one) => one.textContent === 'Yeni Ağaç') ?? document.body)
      typeInto(NEW)
      press('Tab')
      press('Escape')
      scrollBy({ top: 0 })
    }
    const person = new Person(woods, names, roll, dice(seed + 500), order, isKitThere)
    await person.begin()
    for (let i = 0; i < STEPS; i += 1) await person.step()
    await person.finish()
    if (hasNewRow) {
      scrollBy({ top: parseFloat(query('.grid-body').style.height) })
      const rows = all('.grid-row.is-new').map((one) => one.textContent)
      expect(rows).toEqual([expect.stringContaining(NEW)])
    }
  })
})
