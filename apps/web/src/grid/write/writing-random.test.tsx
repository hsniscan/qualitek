import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { column as columnOf } from '../../test/grid-fixtures.ts'
// Loaded with the test: its first press need not wait for it.
import '../../card/CardPanel.tsx'
import {
  arrangeCard,
  card,
  cardBeside,
  closeCard,
  inCard,
  treeInCard,
} from '../../card/test-beside.tsx'
import { NEXT_WAIT_MS } from '../../card/use-card.ts'
import '../row-menu/RowMenu.tsx'
import { change, field, operation, page } from '../history/test-history.ts'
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
import { AFTER_BOX_MS } from './use-quiet.ts'

// One rule holds whatever happens meanwhile (decision 0024, section 1): what is typed after a cell was chosen
// goes whole into the cells it was typed for; or, from where it is let go of, none of it goes anywhere until the
// person chooses a cell again, and they are told. The record it is for is the one that stood there on screen when
// the key was pressed; where none did, in a row that is still on its way, it goes nowhere, they are told, and are in
// no cell from then on: whoever types on without a look must not fill in the row before with the value of the next.
// After such a letter no key does anything, whichever it is, until Esc or a press.
// Here somebody types codes that are all different while pages come, lists change, records go and come back, others
// are added above them and between those just written, and some move together to another place, also while the button
// is down and while the person looks elsewhere: with the keys, the mouse, a pen and a finger, in cells with a text and
// in one that names a record. A code that is saved or looked up in part, in another record, or not at all without a word,
// breaks the rule. So does a cell they are in and have not chosen: one that comes back, that has become another
// record, that they were in before a press, or that has let go of what they typed.

setupGrid()
installDialogDouble()
beforeEach(() => {
  // The list of a cell is asked for when the typing has stopped.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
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
/** What the table may be drawn from by the time the rights or the definition have changed. */
const LATER: readonly GridView[] = [
  VIEW,
  { ...VIEW, columns: VIEW.columns.slice(0, -1) },
  { ...VIEW, columns: [...VIEW.columns, columnOf('added', 'Yeni sütun', 'text')] },
]
const NOTE = 1
const LAST = 2
const GUARD = 3
/** The last is in no column: it is written in the card only. */
const FIELD = ['', 'note', 'last', 'guard', 'bark'] as const
const SPACING = 28
/** So many cells wait at most (typing.ts); what is typed behind them is not taken. */
const MOST_CELLS = 21
/** In these trees nobody may write a note: it is known once they are read. */
const isLocked = (tree: number | null, column: number): boolean =>
  column === NOTE && tree !== null && tree % 3 === 1
const writable = (tree: number): readonly string[] =>
  isLocked(tree, NOTE) ? ['last', 'guard', 'bark'] : ['note', 'last', 'guard', 'bark']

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
/** The history tells of one change of `last` in every tree: this stood there before what stands there now. */
class Past {
  text = 'M000Z'
  /** Whose history was asked for last. */
  tree = -1
  readonly ask = (woods: () => Woods) => (record: string) => {
    this.tree = Number(record.slice('tree-'.length))
    const now = woods().rowAtServer(this.tree).values['last'] ?? null
    const operations = [operation(1, [change('last', this.text, now)])]
    const read = page(operations, { fields: [field('last', 'Son sütun')] })
    return Promise.resolve({ kind: 'page', page: read } as const)
  }
}
const sheet = (): HTMLDialogElement | null => document.querySelector('dialog.edit-sheet')

interface Token {
  readonly text: string
  /** The tree that stood there when it was typed; see `Place`. Empty: none, and it goes nowhere. */
  readonly trees: readonly number[]
  readonly column: number
  /** All that was said since it was begun. */
  readonly said: string[]
  /** Some of it was typed while they stood nowhere. */
  isBroken: boolean
  isDone: boolean
  isDropped: boolean
  /** Typed in the card: what is said over the table is not about it. */
  readonly isInCard?: true
  /** Left in the card with Esc: it goes nowhere at all. */
  isLeft?: true
}
interface Place {
  readonly row: number
  readonly column: number
  /** Where Enter leads back to. */
  readonly run: number
  /**
   * The tree that is seen there; none while the row is on its way. More than one only where Enter has led beyond the
   * rows that are drawn, before a cell could be opened: one that has stood beside the last.
   */
  readonly trees: readonly number[]
  /** Nothing was typed for it yet. */
  readonly isUntouched?: true
}
const COMING = 'Satır yükleniyordu, yazdığınız kaydedilmedi.'
/** For as long as no key does anything. */
const REFUSED = `${COMING} Esc'e basın`
/** What somebody presses who types on without a look, or tries to get on. */
const ANY_KEY: readonly (readonly [string, KeyboardEventInit?])[] = [
  ...['Enter', 'ArrowDown', 'Tab', 'Enter', 'ArrowDown', 'Tab', 'ArrowUp'].map(
    (key) => [key] as const,
  ),
  ...['PageDown', 'Home', 'End', 'Delete', 'Backspace', 'F2', ' '].map((key) => [key] as const),
  ...['z', 'y', 'g', 'End'].map((key) => [key, { ctrlKey: true }] as const),
  ...['Tab', 'Enter'].map((key) => [key, { shiftKey: true }] as const),
]
const FULL = 'yazdıklarınız alınmıyor'

function dice(seed: number): (sides: number) => number {
  let state = seed * 7919 + 17
  return (sides) => {
    state = (state * 48_271) % 2_147_483_647
    return state % sides
  }
}

/** What somebody does with a box that is open in the card. */
const CARD_WAYS = [
  ...['Enter', 'Tab', 'Escape', 'row', 'tab', 'link', 'close', 'anew', 'beside'],
] as const
/** How often each of them was done with a text in the box, in the runs together. */
const inCards = new Map<string, number>()

/** How often "Hücreye git" was pressed twice, and in the middle of a text, and a sheet by the touch that opened it. */
const total = {
  ...{ goneTwice: 0, goneAgain: 0, held: 0, renewed: 0, renewedInText: 0 },
  /** How often a value was hidden from the card while a text of it was in a box, on its way or listed. */
  hidden: 0,
}

class Person {
  readonly #woods: Woods
  readonly #roll: (sides: number) => number
  /** Of its own: what else happens does not hang on whether anything was undone. */
  readonly #rollUndo: (sides: number) => number
  /** Of its own as well: whether "Hücreye git" is pressed once more. */
  readonly #rollAgain: (sides: number) => number
  /** Of its own as well: when the table is read anew, and as what. */
  readonly #rollView: (sides: number) => number
  /** Of its own as well: what is done in the card. */
  readonly #rollCard: (sides: number) => number
  /** Of its own as well: how the card is arranged by then. */
  readonly #rollArranged: (sides: number) => number
  /** Of the columns there are now, the last to write in. */
  #end_: typeof LAST | typeof GUARD = GUARD
  /** They were in no cell of this table yet. */
  #isNew = false
  #isBesideCard = false
  readonly #tokens: Token[] = []
  readonly #trail: string[] = []
  /** Which tree stands where, in every state this list has had; another list has its own. */
  #orders: number[][]
  /** The same of all lists. */
  readonly #everyOrder: number[][]
  /** Where what they type goes; null: they have been put out of their cell, and chose none since. */
  #place: Place | null = null
  /** The letters wait: the cell on screen is the first of them, and the one they are in by now so many further on. */
  #waits: { readonly cells: number } | null = null
  /** A letter was refused: no key does anything. */
  #isRefused = false
  /** Where that was. */
  #refusedAt = ''
  /** Where they stood last. */
  #column = LAST
  /** The button is down: which cell comes of it is seen when it is up. */
  #isDown = false
  /** What was said when they chose their cell, of others before it. */
  #before = ''
  #spare = TOTAL
  #away: number | null = null
  #isKitThere: boolean
  readonly #names: Names
  readonly #past: Past
  readonly #create: GridView['create']

  constructor(
    woods: Woods,
    names: Names,
    past: Past,
    roll: (sides: number) => number,
    rollUndo: (sides: number) => number,
    rollAgain: (sides: number) => number,
    rollView: (sides: number) => number,
    rollCard: (sides: number) => number,
    rollArranged: (sides: number) => number,
    order: number[],
    isKitThere: boolean,
    create: GridView['create'],
  ) {
    this.#create = create
    this.#woods = woods
    this.#names = names
    this.#past = past
    this.#roll = roll
    this.#rollUndo = rollUndo
    this.#rollAgain = rollAgain
    this.#rollView = rollView
    this.#rollCard = rollCard
    this.#rollArranged = rollArranged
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
    throw new Error(
      `${what}\n  ${this.#trail.slice(-Number(process.env['TRAIL'] ?? 40)).join('\n  ')}\n${now}`,
    )
  }

  #cell(): HTMLElement | null {
    return query('.grid-body').querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')
  }
  #rowOf(element: Element | null): number {
    return Number(element?.closest('[data-row]')?.getAttribute('data-row') ?? -1)
  }
  #whereNow(): string {
    const cell = this.#cell()
    return `row ${String(this.#rowOf(cell))}, column ${cell?.getAttribute('data-column') ?? '?'}`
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

  #isGrey(row: number): boolean {
    return rowAt(row)?.classList.contains('is-coming') === true
  }
  /** Which tree is seen in the next row, or the one before, when the key is pressed. */
  #beside(place: Place, by: 1 | -1): Place {
    const drawn = all('.grid-body > [data-row]').map((one) => this.#rowOf(one))
    // Where more than one may be meant, what stands beside one of them says nothing of the others.
    const [only, ...others] = place.trees
    const own = others.length > 0 ? undefined : drawn.find((row) => this.#treeIn(row) === only)
    const next = own === undefined ? undefined : drawn.find((row) => row === own + by)
    const isGrey = next !== undefined && this.#isGrey(next)
    const tree = next === undefined ? null : this.#treeIn(next)
    const near = (): readonly number[] => [
      ...new Set(
        this.#everyOrder.flatMap((order) =>
          place.trees.flatMap((one) => {
            const at = order.indexOf(one)
            return at < 0 ? [] : (order[at + by] ?? [])
          }),
        ),
      ),
    ]
    return {
      ...{ row: place.row + by, column: place.run, run: place.run, isUntouched: true },
      // Far from what is on screen it comes into sight with the key.
      trees:
        isGrey || (tree === null && this.#waits === null) ? [] : tree === null ? near() : [tree],
    }
  }
  #placeAt(row: number, column: number): Place {
    const tree = this.#treeIn(row)
    return { row, column, run: column, trees: tree === null ? [] : [tree] }
  }
  #isOpen(text: string): boolean {
    return box()?.value.endsWith(text) === true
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
    if (said.includes(REFUSED) !== this.#isRefused)
      this.#fail(`keys are ${this.#isRefused ? 'taken' : 'refused'} by now, and nobody did that`)
    if (this.#isRefused && document.activeElement !== query('[role="grid"]'))
      this.#fail('no key does anything, and the focus has gone elsewhere')
    if (cell !== null && this.#place === null)
      this.#fail(`in row ${String(this.#rowOf(cell))}, and has not chosen it`)
    if (cell !== null && this.#isLetGo())
      this.#fail(`still in row ${String(this.#rowOf(cell))}, and what was typed is let go of`)
    if (cell !== null) this.#isNew = false
    if (cell === null && this.#place !== null) {
      this.#note('  out of the cell')
      this.#place = null
    }
    // Once its row and what writing takes are there it waits no more; it may be closed to them.
    const wasWaiting = this.#waits !== null
    const isThere = this.#isKitThere && this.#treeIn(this.#rowOf(cell)) !== null
    if (box() !== null || isThere) this.#waits = null
    // Also where Enter has led to a row that is not read: nothing behind it is taken.
    else if (wasWaiting && said.includes(FULL)) this.#waits = { cells: MOST_CELLS }
    if (this.#place !== null && cell !== null) this.#stand(this.#place, cell, wasWaiting)
    for (const token of this.#tokens)
      if (!token.isDone && this.#place === null) token.isBroken = true
  }
  /** Where they are by the screen; which tree that is must be what they chose. */
  #stand(place: Place, cell: HTMLElement, wasWaiting: boolean): void {
    if (this.#waits !== null) return
    const row = this.#rowOf(cell)
    const tree = this.#treeIn(row)
    // The one that was next has gone, and nothing was typed for it: it is the one that stands there now.
    const isOpen = place.trees.length === 0 || (wasWaiting && place.isUntouched === true)
    if (tree === null && !this.#isGrey(row)) this.#fail('nothing is drawn where they are')
    if (!isOpen && (tree === null || !place.trees.includes(tree)))
      this.#fail(`in tree ${String(tree)}, and has chosen ${place.trees.join()}`)
    const column = Number(cell.getAttribute('data-column') ?? place.column)
    this.#place = { ...place, row, column, trees: tree === null ? [] : [tree] }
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
    const left = this.#tokens.filter(({ isLeft }) => isLeft === true)
    const known = left.length === 0 ? '' : JSON.stringify([this.#woods.sent, this.#listed()])
    for (const { text } of left)
      if (known.includes(text)) this.#fail(`${text} was left with Esc, and is saved or listed`)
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
        if (!token.trees.includes(tree) || FIELD[token.column] !== field)
          this.#fail(`${what}: typed for ${token.trees.join()}, ${FIELD[token.column] ?? '?'}`)
      }
    }
  }

  #key(key: string, held: KeyboardEventInit = {}): void {
    const element = box()
    const before = this.#said().match(/“[^”]*”/g) ?? []
    const coming = this.#said().includes(COMING) ? [COMING] : []
    if (key.length === 1 && element !== null && document.activeElement === element) {
      const { selectionStart: from, selectionEnd: to, value } = element
      typeInto(value.slice(0, from ?? 0) + key + value.slice(to ?? 0))
      // Also when the same letter was written over.
      box()?.setSelectionRange((from ?? 0) + 1, (from ?? 0) + 1)
    } else press(key, held)
    const now = this.#said()
    if (key.length === 1 && [...before, ...coming].some((text) => !now.includes(text)))
      this.#fail(`no longer said after another letter: ${[...before, ...coming].join()}`)
  }

  /** Once a letter was refused: nothing comes of it, whatever it is. */
  #passedOver(): void {
    const [key, held] = ANY_KEY[this.#roll(ANY_KEY.length)] ?? ['Enter']
    this.#note(`${key}, for nothing`)
    const now = (): string => JSON.stringify([this.#woods.sent, this.#woods.writes.seen()])
    const before = [now(), query('.grid-scroller').scrollTop]
    if (!press(key, held).defaultPrevented) this.#fail('the browser takes it')
    expect([now(), query('.grid-scroller').scrollTop]).toEqual(before)
    this.#look()
  }
  /** A button beside the table. */
  #clickBeside(element: HTMLElement): void {
    hand('pointerdown', element, { by: 'mouse' })
    this.#isRefused = false
    click(element)
  }

  /** `isFast`: nothing happens meanwhile, and Enter leads on. `isLost`: the list changes under half of it, and back. */
  async #type(isFast = false, isLost = false): Promise<void> {
    // Nobody writes in the number.
    for (let i = 0; i < 20 && this.#place?.column === 0; i += 1) await this.#click()
    const text = `M${String(this.#tokens.length + 1).padStart(3, '0')}Z`
    if (this.#place !== null) {
      const { row, column, run, trees } = this.#place
      this.#place = { row, column, run, trees }
    }
    const at = this.#place
    const isFull = (this.#waits?.cells ?? 0) >= MOST_CELLS
    const isEarly = at !== null && at.trees.length === 0 && this.#waits === null
    const token: Token = {
      ...{ text, column: at?.column ?? 0, said: [], trees: at?.trees ?? [] },
      ...{ isBroken: at === null || isFull || isEarly, isDone: false, isDropped: false },
    }
    this.#tokens.push(token)
    this.#note(
      `${text} for ${at === null ? 'no cell' : `row ${String(at.row)} (${token.trees.join()})`}${isEarly ? ', too early' : ''}`,
    )
    if (at?.trees.length === 1 && isLocked(at.trees[0] ?? null, token.column)) {
      this.#key('M')
      if (box() !== null) this.#fail('a cell that is closed has opened')
      ;[token.isBroken, token.isDone, token.isDropped] = [true, true, true]
      this.#look()
      return
    }
    const isPaused = isLost || (!isFast && this.#roll(2) === 0)
    const pause = isPaused ? 1 + this.#roll(4) : -1
    if (isEarly) this.#refusedAt = this.#whereNow()
    for (const [i, letter] of Array.from(text).entries()) {
      if (i === pause && this.#rollAgain(4) > 0) this.#goAgain()
      if (i === pause) await (isLost ? this.#withoutAndBack() : this.#happens())
      if (i === pause && !isLost && this.#rollView(16) === 0) await this.#renewed(true)
      this.#key(letter)
      if (isEarly && i === 0) {
        if (this.#cell() !== null || !this.#said().includes(COMING))
          this.#fail('no row was there, and they are still in the cell or have not been told')
        this.#place = null
        this.#isRefused = true
      }
      if (box() === null && this.#place !== null) this.#waits ??= { cells: 0 }
      this.#look()
    }
    const isTaken = token.isBroken || !this.#isKitThere || this.#place === null || pause !== -1
    if (!isTaken && !this.#isOpen(text)) this.#fail('a row that is there has not taken it')
    if (token.trees.length === 0 && !token.isBroken) this.#fail('taken for no tree at all')
    await this.#end(token, isFast ? 9 : this.#roll(11))
  }
  /**
   * A column is filled in from row to row, over the edge of a page that is on its way, or before a cell can be opened:
   * sometimes more than there is room for. Nobody looks up: they type on also where nothing takes it any more.
   */
  async #run(): Promise<void> {
    if (sheet() !== null) return
    if (this.#waits === null) {
      if (this.#roll(2) === 0) {
        this.#list()
        await this.#woods.answerOne()
        this.#look()
      }
      const top = (100 * (1 + this.#roll(2)) - 4 - this.#roll(12)) * SPACING
      this.#note(`scroll to ${String(top)}`)
      scrollBy({ top })
      if (this.#roll(2) === 0) await this.#woods.answerOne()
      this.#look()
      await this.#click()
    }
    const cells = this.#roll(3) === 0 ? MOST_CELLS + 2 : 2 + this.#roll(8)
    for (let i = 0; i < cells && sheet() === null; i += 1) {
      if (this.#waits === null && this.#roll(3) === 0) await this.#happens()
      await this.#type(true)
    }
    await this.#woods.answerRows()
    this.#look()
  }

  async #end(token: Token, asked: number): Promise<void> {
    // There is room for nothing more: every key is passed over, and only letters are said to be.
    const way = (this.#waits?.cells ?? 0) >= MOST_CELLS && asked !== 2 ? 9 : asked
    const place = this.#place
    if (this.#isRefused && way !== 0 && way !== 2) this.#passedOver()
    else if (this.#isRefused && way === 0) {
      this.#note('Escape, and back')
      this.#isRefused = false
      this.#key('Escape')
      // a row that is not read has no columns to tell, neither then nor by now
      const [now, then] = [this.#whereNow(), this.#refusedAt]
      const isUntold = [now, then].some((where) => where.endsWith('?'))
      const rowOf = (where: string): string => where.split(',')[0] ?? ''
      // another list is on its way: it has no row to go back to yet, and they are in no cell
      if (this.#cell() === null && query('[role="grid"]').classList.contains('is-stale')) return
      if (isUntold ? rowOf(now) !== rowOf(then) : now !== then)
        this.#fail(`Esc has led to ${this.#whereNow()}, and not to ${this.#refusedAt}`)
      this.#chose()
    } else if (sheet() !== null && way < 6) this.#inSheet(token)
    else if (place?.column === GUARD && box() !== null && way > 0 && way < 5) {
      await this.#choose(token.text, way === 1)
      this.#chose()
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
      this.#note('ArrowDown')
      if (place !== null) this.#place = { ...place, run: place.column }
      this.#waits = null
      this.#key('ArrowDown')
      // It is changed and not written over: an arrow stays in the text.
      if (box()?.value.includes(token.text) === true) this.#key('Enter')
      this.#chose()
    } else if (way === 2) {
      token.isDone = true
      await this.#click()
    } else if (way === 3 && place !== null && place.column < this.#end_) {
      this.#note('Tab')
      this.#place = { ...place, column: place.column + 1 }
      this.#further()
      this.#key('Tab')
    } else {
      // Under the last one there may be a new row (new-rows-random.test.tsx).
      const isLast = place?.row === TOTAL - 1 && document.querySelector('.write-problems') !== null
      const isUp = isLast || (way === 4 && (place?.row ?? 0) > 1)
      this.#note(isUp ? 'Shift+Enter' : 'Enter')
      const next = place === null ? null : this.#beside(place, isUp ? -1 : 1)
      if (next !== null && (isUp || (place?.row ?? 0) < TOTAL - 1)) this.#place = next
      this.#further()
      this.#key('Enter', { shiftKey: isUp })
    }
    token.isDone = true
    this.#look()
  }

  #further(): void {
    if (this.#waits !== null) this.#waits = { cells: this.#waits.cells + 1 }
  }

  /** One of the buttons of the sheet, or beside it. */
  #inSheet(token: Token): void {
    const names = ['Kaydet', 'Sonraki hücre', 'Vazgeç', 'Kaydet']
    const name = names[this.#roll(names.length + 1)]
    this.#note(name ?? 'beside the sheet')
    if (name === 'Vazgeç') token.isDropped = true
    const buttons = [...(sheet()?.querySelectorAll('button') ?? [])]
    const button = buttons.find((one) => [one.ariaLabel, one.textContent].includes(name ?? ''))
    this.#pressSheet(button ?? sheet() ?? document.body)
  }
  /** The second touch of what has opened it comes first, and does nothing: then it is seen, and pressed. */
  #pressSheet(target: HTMLElement): void {
    const open = sheet()
    if (open?.querySelector('.edit-sheet-foot [aria-disabled="true"]') != null) {
      const before = box()
      click(target)
      if (sheet() !== open || box() !== before) this.#fail('the second touch has pressed something')
      total.held += 1
      act(() => {
        vi.advanceTimersByTime(AFTER_BOX_MS)
      })
    }
    click(target)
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
  #chose(): void {
    const cell = this.#cell()
    if (cell === null) return
    const run = this.#place?.run
    this.#place = this.#placeAt(this.#rowOf(cell), Number(cell.dataset['column'] ?? this.#column))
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
      // What is let go of meanwhile is said until the button is up, and they are in another cell.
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
    // Of a list that is on its way to become another one no row is waited for.
    const isPast = place.trees.length === 0 && all('.grid.is-stale').length > 0
    if (cell === null && !isHeld && slide < 2 && !isPast) this.#fail('the press has led nowhere')
    if (cell !== null && slide > 1) this.#fail('they are in a cell, and have chosen none')
    // Chosen and lost at once in such a list it was chosen all the same: what they typed before is told no more.
    if (cell !== null || by === 'mouse' || isPast) this.#isRefused = false
    this.#place = cell === null ? null : place
    this.#look()
    const now = this.#place
    if (now !== null && now.column !== column) this.#fail('the press has led to another column')
    if (now?.trees.length === 0 && now.row !== row) this.#fail('the press has led to another row')
  }
  async #click(): Promise<void> {
    // Nothing beside it can be pressed while it is there.
    const open = sheet()
    if (open !== null) this.#pressSheet(open)
    const rows = [
      ...query('.grid-body').querySelectorAll<HTMLElement>(':scope > [data-row]:not(.is-new)'),
    ]
    const element = rows.filter((one) => !one.contains(box()))[this.#roll(rows.length - 1)]
    if (element === undefined) return
    const column = Math.min(NOTE + this.#roll(3), this.#end_)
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

  /** What is half typed when its row leaves the list is not saved: once that is back they go to it. */
  async #loseAndGo(): Promise<void> {
    if (sheet() !== null || this.#isRefused || !this.#isKitThere) return
    await this.#click()
    if (sheet() !== null || this.#place?.trees.length !== 1) return
    await this.#type(false, true)
    await this.#go()
  }
  async #withoutAndBack(): Promise<void> {
    const row = this.#rowOf(this.#cell())
    const before = this.#order
    const without = before.map((tree, at) => (at === row ? (this.#spare += 1) : tree))
    this.#note('its record goes, and is back')
    for (const order of [without, before]) {
      const orders = [order]
      this.#orders = orders
      this.#everyOrder.push(order)
      this.#woods.listLater(TOTAL, (at) => orders.at(-1)?.[at] ?? at)
      scrollBy({ top: Math.max(row, 0) * SPACING })
      await this.#woods.answerRows()
      this.#look()
    }
  }

  /** From the list of what was not saved, to one of its cells; the text there is written over. */
  async #go(): Promise<void> {
    const open = sheet()
    if (open !== null) this.#pressSheet(open)
    const status = all('.write-problems')[0]
    if (status === undefined) return
    if (status.getAttribute('aria-expanded') !== 'true') this.#clickBeside(status)
    const ways = all('.problem-actions button').filter(
      (one) =>
        one.textContent === 'Hücreye git' &&
        one.closest('.problem-line')?.textContent.startsWith('Yeni satır') !== true,
    )
    const way = ways[this.#roll(Math.max(1, ways.length))]
    if (way === undefined) return
    this.#note(`the way to ${way.closest('.problem-line')?.textContent ?? ''}`)
    this.#clickBeside(way)
    // As with a double click: the line may be another by then, or gone.
    if (way.isConnected && this.#rollAgain(4) > 0) {
      this.#note('  pressed twice')
      total.goneTwice += 1
      this.#clickBeside(way)
    }
    this.#waits = null
    if (box() === null && this.#cell() !== null)
      this.#fail('on the way to another cell, and still in one')
    this.#chose()
    if (box() === null) press('Escape')
    else box()?.select()
    this.#before = this.#said()
    await settle()
    this.#look()
    // At once, as whoever has come to put it right.
    if (box() !== null && this.#rollAgain(4) > 0) await this.#type(this.#rollAgain(2) === 0)
  }

  /** The way to the cell that is open, in the middle of what is typed there: nothing comes of it. */
  #goAgain(): void {
    const [cell, element] = [this.#cell(), box()]
    const tree = this.#treeIn(this.#rowOf(cell))
    if (element === null || tree === null || sheet() !== null) return
    const number = this.#woods.rowAtServer(tree).key
    const column = VIEW.columns[Number(cell?.getAttribute('data-column'))]?.name['tr'] ?? ''
    const way = all('.problem-line')
      .filter((line) => line.textContent.startsWith(`${number}${column}`))
      .flatMap((line) => [...line.querySelectorAll('button')])
      .find(({ textContent }) => textContent === 'Hücreye git')
    if (way === undefined) return
    this.#note(`the way to the open cell, ${number} ${column}`)
    const [value, sent] = [element.value, this.#woods.sent.length]
    this.#clickBeside(way)
    if (box() !== element || element.value !== value || document.activeElement !== element)
      this.#fail('the box has not stayed as it was')
    if (this.#cell() !== cell || this.#woods.sent.length !== sent)
      this.#fail('the way to the open cell has led elsewhere, or has written')
    total.goneAgain += 1
    this.#before = this.#said()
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
    this.#isRefused = false
    if (isLoose && this.#cell() !== null) this.#fail('still in the cell that waited')
    this.#look()
    await this.#happens()
    act(() => {
      ;(this.#cell() ?? query('[role="grid"]')).focus()
    })
    // As in any table nobody was in yet: whoever comes with Tab is in the first cell.
    if (this.#isNew && this.#cell() !== null) this.#chose()
    this.#look()
  }

  /**
   * The history of the row they are in, from the line under the table or from the sheet, and back: what stood in an
   * open cell is written, what waited is let go of, and they are in the cell they were in, if that is still there.
   */
  async #history(): Promise<void> {
    if (this.#isBesideCard) {
      await this.#card()
      return
    }
    const named = (all_: Iterable<HTMLElement>, name: string): HTMLElement | undefined =>
      [...all_].find((one) => [one.ariaLabel, one.textContent].includes(name))
    const from = sheet()?.querySelectorAll('button') ?? all('.grid-status button')
    const button = named(from, 'Geçmiş')
    if (button === undefined) return
    this.#note(sheet() === null ? 'the history' : 'the history, from the sheet')
    const isLoose = this.#waits !== null
    this.#past.text = `M${String(this.#tokens.length + 1).padStart(3, '0')}Z`
    this.#pressSheet(button)
    await settle()
    if (card()?.contains(document.activeElement) !== true) this.#fail('the history has not opened')
    this.#waits = null
    if (box() !== null) this.#fail('the cell is still open beside the history')
    if (isLoose && this.#cell() !== null) this.#fail('still in the cell that waited')
    this.#look()
    await this.#happens()
    await settle()
    const old = card()?.querySelector<HTMLElement>('.history-write')
    if (old != null && this.#rollUndo(2) === 0) {
      this.#writeOld(old)
      await settle()
      this.#look()
      // They are in the table by now, and it stays: a letter is for their cell, and so is the next one.
      const stands = document.activeElement
      await closeCard()
      if (document.activeElement !== stands) this.#fail('the card has taken them from their cell')
      this.#look()
      return
    }
    inCard('Kartı kapat').focus()
    await closeCard()
    const back = this.#cell() ?? query('[role="grid"]')
    if (document.activeElement !== back) this.#fail('the history has not led them back')
    this.#look()
  }

  /**
   * The card of a row (decision 0032, section 3), with its button or with Ctrl and Enter, and from it to the rows
   * beside: an open cell is written, what waited is let go of, and the focus stays in the card until it is closed.
   */
  async #card(): Promise<void> {
    if (sheet() !== null || this.#isRefused) return
    const buttons = all('.grid-card-open')
    const button = buttons[this.#roll(buttons.length + 1)]
    this.#note(button === undefined ? 'the card, by the key' : 'the card, by its button')
    if (button === undefined) press('Enter', { ctrlKey: true })
    else {
      hand('pointerdown', button)
      if (box() !== null) this.#fail('the cell is still open under the press')
      hand('pointerup', button)
      click(button)
      this.#chose()
      // The press has let go of what waited for its cell, and that is said.
      this.#waits = null
    }
    this.#look()
    await settle()
    this.#look()
    if (card() === null) {
      if (button !== undefined) this.#fail('the card has not opened')
      return
    }
    if (box() !== null) this.#fail('the cell is still open beside the card')
    // Most of the time what writing takes has come by then.
    if (!this.#isKitThere && this.#rollCard(4) > 0) {
      await this.#one(4)
      await settle()
      this.#look()
    }
    for (let steps = this.#roll(4); steps > 0 && card() !== null; steps -= 1) {
      await this.#writeInCard()
      if (card() !== null && this.#rollCard(2) === 0) await this.#stepInCard()
      this.#look()
      await this.#one(this.#roll(13))
      await settle()
      this.#look()
    }
    if (card() !== null) {
      const button_ = inCard('Kartı kapat')
      act(() => {
        button_.focus()
      })
      await closeCard()
    }
    if (this.#isNew && this.#cell() !== null) this.#chose()
    const back = this.#cell() ?? query('[role="grid"]')
    if (document.activeElement !== back) this.#fail('the card has not led them back')
    this.#look()
  }
  /** To the row beside, if the card is of a row of the table. */
  async #stepInCard(isFocused = true): Promise<void> {
    const name = this.#rollCard(3) === 0 ? 'Önceki kayıt' : 'Sonraki kayıt'
    const button = card()?.querySelector<HTMLElement>(`button[aria-label="${name}"]`)
    if (button == null) return
    const canGo = button.ariaDisabled !== 'true'
    this.#note(`  ${name}${canGo ? '' : ', and there is no such row'}`)
    if (isFocused)
      act(() => {
        button.focus()
      })
    click(button)
    if (canGo) this.#chose()
    await settle()
    if (isFocused && card()?.contains(document.activeElement) !== true)
      this.#fail('the focus has left the card')
  }
  /**
   * A value of the card is pressed and typed over (decision 0032, "Parça Y"), and then they do anything at all: what they
   * have typed is at the server in the tree the card showed them, or waits, or is listed; unless they left it with Esc.
   */
  async #writeInCard(): Promise<void> {
    // The record they have gone on to is read a moment later.
    act(() => {
      vi.advanceTimersByTime(NEXT_WAIT_MS)
    })
    await settle()
    const values = [...(card()?.querySelectorAll<HTMLElement>('button[data-value]') ?? [])]
    const button = values[this.#rollCard(Math.max(1, values.length))]
    // Read again, or nobody writes for now.
    if (button === undefined) return
    const { value: path = '' } = button.dataset
    act(() => {
      button.focus()
    })
    click(button)
    if (card()?.contains(box()) !== true) this.#fail(`the value ${path} has not opened`)
    await this.#typeInCard(path)
  }
  async #typeInCard(path: string): Promise<void> {
    const tree = treeInCard()
    const column = FIELD.findIndex((one) => one === path)
    if (tree === null || column < 0) this.#fail(`${path} is open on no tree`)
    const text = `M${String(this.#tokens.length + 1).padStart(3, '0')}Z`
    const token: Token = {
      ...{ text, trees: [tree], column, said: [], isInCard: true },
      ...{ isBroken: false, isDone: true, isDropped: false },
    }
    this.#tokens.push(token)
    this.#note(`  ${text} in the card, for ${path} of tree ${String(tree)}`)
    if (this.#rollCard(5) === 0) {
      const other = (['note', 'last', 'bark'] as const)[this.#rollCard(3)] ?? 'note'
      this.#note(`  somebody else writes ${other} there`)
      this.#woods.byOther(tree, { [other]: `other ${text.slice(1, -1)}` })
    }
    typeInto(text)
    if (this.#rollCard(2) === 0) {
      await this.#one(this.#roll(13))
      await settle()
      this.#look()
      const own = card()?.contains(box()) === true ? box() : null
      if (own === null) {
        this.#note('  its box has gone')
        this.#isKept(token)
        return
      }
      if (own.value !== text) this.#fail(`${text} has gone from its box`)
    }
    const way = CARD_WAYS[this.#rollCard(CARD_WAYS.length)] ?? 'Enter'
    this.#note(`  ${way}`)
    inCards.set(way, (inCards.get(way) ?? 0) + 1)
    if (way === 'Escape') [token.isDropped, token.isLeft] = [true, true]
    await this.#leaveBox(way)
    await settle()
    if (way !== 'Escape') this.#isKept(token)
    this.#look()
    // Tab has led on to the next value.
    const next = card()?.querySelector<HTMLElement>('.record-edit')?.dataset['value']
    if (next !== undefined) await this.#typeInCard(next)
    else if (this.#rollCard(6) === 0) await this.#undo()
  }
  async #leaveBox(way: (typeof CARD_WAYS)[number]): Promise<void> {
    // Half of the presses leave the focus in the box, as a screen reader does it: nothing but the card writes it then.
    const isFocused = this.#rollCard(2) === 0
    const pressed = (element: HTMLElement | null | undefined): void => {
      if (element == null) return
      if (isFocused)
        act(() => {
          element.focus()
        })
      click(element)
    }
    if (way === 'Enter' || way === 'Tab' || way === 'Escape') {
      press(way)
      await settle()
      if (card()?.contains(document.activeElement) !== true)
        this.#fail(`${way} has led out of the card`)
    } else if (way === 'row') {
      const rows = [
        ...query('.grid-body').querySelectorAll<HTMLElement>(':scope > [data-row]:not(.is-new)'),
      ]
      const row = this.#rowOf(rows[this.#rollCard(Math.max(1, rows.length))] ?? null)
      if (row >= 0) await this.#press(row, LAST, 'mouse')
    } else if (way === 'tab') {
      const tabs = (): HTMLElement[] => [
        ...(card()?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []),
      ]
      pressed(tabs().at(-1))
      await settle()
      if (box() !== null) this.#fail('the box is open on another tab')
      pressed(tabs()[0])
    } else if (way === 'link') pressed(card()?.querySelector<HTMLElement>('a.record-link'))
    else if (way === 'close') await closeCard()
    else if (way === 'anew') await this.#renewed(false, true)
    else {
      await this.#stepInCard(isFocused)
      // A linked record has no row beside it, nor has the last one, and the card waits for one that is on its way.
      if (card()?.contains(box()) !== true) return
      this.#note('  still in the box: Enter')
      press('Enter')
    }
  }
  /** The texts of the cells that were not saved. */
  #listed(): readonly string[] {
    const { problems } = this.#woods.writes.seen()
    return problems.flatMap(({ cells }) => cells.map(({ text }) => text))
  }
  /** At the server in this tree, waiting for it, or listed. */
  #isKept({ text, trees, column }: Token): void {
    const { cellAt } = this.#woods.writes.seen()
    const field = FIELD[column] ?? ''
    const isSaved = this.#woods.rowAtServer(trees[0] ?? -1).values[field] === text
    const isWaiting = cellAt(`tree-${String(trees[0])}`, { field })?.text === text
    if (!isSaved && !isWaiting && !this.#listed().includes(text))
      this.#fail(`${text} of the card is nowhere`)
  }

  /**
   * The menu of a row (decision 0023, NK-3 §1), with the other button of the mouse, with a key or from the line under the
   * table: while it is open a letter goes nowhere, it is of the row they chose, and they are in that cell after it.
   */
  async #menu(): Promise<void> {
    if (sheet() !== null) return
    const how = this.#rollUndo(3)
    if (how === 0) this.#pressOther()
    else if (how === 1) {
      this.#note('the menu, by key')
      press('F10', { shiftKey: true })
    } else {
      const button = all('.row-acts')[0]
      if (button === undefined) return
      this.#note('the menu, by its button')
      this.#clickBeside(button)
    }
    const cell = this.#cell()
    const tree = this.#treeIn(this.#rowOf(cell))
    const menu = (): HTMLElement | null => document.querySelector<HTMLElement>('.row-menu')
    if (menu() === null) {
      const isOff = this.#isRefused || cell === null || tree === null || box() !== null
      if (!isOff) this.#fail('the menu has not opened')
      this.#look()
      return
    }
    if (box() !== null) this.#fail('the cell is still open under the menu')
    this.#waits = null
    this.#look()
    for (let i = 0; i < 2; i += 1) {
      if (menu()?.contains(document.activeElement) !== true) this.#fail('the menu has no focus')
      const number = menu()?.querySelector('.row-menu-number')?.textContent
      if (number !== this.#woods.rowAtServer(tree ?? -1).key)
        this.#fail(`the menu is of another row than ${String(tree)}`)
      this.#key('M')
      if (box() !== null) this.#fail('a letter has gone past the menu')
      await this.#happens()
      if (menu() === null) return
    }
    const way = this.#rollUndo(3)
    if (way === 0) {
      this.#note('Escape')
      press('Escape')
      const back = this.#cell() ?? query('[role="grid"]')
      if (menu() !== null || document.activeElement !== back)
        this.#fail('the menu has not led them back')
      this.#look()
    } else if (way === 1) await this.#click()
    else {
      this.#note('beside the menu')
      hand('pointerdown', document.body, { by: 'mouse' })
      if (menu() !== null || document.activeElement !== (this.#cell() ?? query('[role="grid"]')))
        this.#fail('a press beside the menu has not led them back')
      hand('pointerup', document.body, { by: 'mouse' })
      this.#look()
    }
  }
  /** The other button of the mouse, over one of the cells. */
  #pressOther(): void {
    const rows = [
      ...query('.grid-body').querySelectorAll<HTMLElement>(':scope > [data-row]:not(.is-new)'),
    ].filter((one) => !one.contains(box()))
    const element = rows[this.#rollUndo(Math.max(1, rows.length))]
    if (element === undefined) return
    const row = this.#rowOf(element)
    const column = Math.min(NOTE + this.#rollUndo(3), this.#end_)
    this.#note(`the menu of row ${String(row)}, ${FIELD[column] ?? ''}`)
    const place = this.#placeAt(row, column)
    const target = element.querySelector(`[data-column="${String(column)}"]`) ?? element
    const heading = query(`[role="columnheader"][data-column="${String(column)}"]`)
    const frozen = heading.closest<HTMLElement>('.grid-head-rest')?.style.left ?? '0'
    const { left, width } = heading.style
    const x = parseInt(frozen) + parseInt(left) + parseInt(width) / 2
    const how: Hand = { by: 'mouse', button: 2, x }
    hand('pointerdown', target, how)
    if (box() !== null)
      act(() => {
        query('[role="grid"]').focus()
      })
    this.#waits = null
    this.#before = this.#said()
    this.#isRefused = false
    this.#place = this.#cell() === null ? null : place
    this.#column = column
    this.#look()
    hand('contextmenu', target, how)
  }

  /** What stood in the last cell of the row once: written like a code that is typed there, and they are in that cell. */
  #writeOld(button: HTMLElement): void {
    const { tree, text } = this.#past
    this.#note(`${text}, as it was once, for tree ${String(tree)}`)
    const said = { said: [], isBroken: false, isDone: true, isDropped: false }
    this.#tokens.push({ ...said, text, column: LAST, trees: [tree] })
    const before = this.#cell()
    click(button)
    if (card() === null) this.#fail('the card has gone with the old value')
    const cell = this.#cell()
    const row = this.#rowOf(cell)
    const isIn = this.#treeIn(row) === tree && Number(cell?.getAttribute('data-column')) === LAST
    if (isIn) this.#place = this.#placeAt(row, LAST)
    // It has left the list meanwhile: they stay where they were.
    else if (cell !== before) this.#fail('the old value has led them into another cell')
    else if (before !== null) this.#fail('the old value is in another cell than they are in')
    this.#before = this.#said()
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
    if (way === 'Geri al' && !(this.#isRefused && isByKey)) {
      const sent = JSON.stringify(this.#woods.sent)
      for (const token of this.#tokens) if (!sent.includes(token.text)) token.isDropped = true
    }
    const isWaiting = this.#waits !== null
    const [before, isRefused] = [JSON.stringify(this.#woods.writes.seen()), this.#isRefused]
    if (isByKey) press(way === 'Geri al' ? 'z' : 'y', { ctrlKey: true })
    else this.#clickBeside(button ?? document.body)
    if (isByKey && isRefused && JSON.stringify(this.#woods.writes.seen()) !== before)
      this.#fail('undone, though no key does anything')
    // Of the row under the list, whose opening is on its way: they do not want it deleted.
    const question = document.querySelector('dialog[open]:not(.edit-sheet)')
    if (question !== null) {
      this.#note('Vazgeç')
      act(() => {
        question.dispatchEvent(new Event('cancel', { cancelable: true }))
      })
    }
    const now = this.#cell()
    if (this.#rowOf(now) !== row || now?.getAttribute('data-column') !== column)
      this.#fail('an undoing has moved them')
    if (!isWaiting && box() !== null && this.#rollUndo(4) === 0) this.#fail('the box is still open')
    this.#look()
    if (this.#rollUndo(2) === 0) await settle()
    this.#look()
  }

  /**
   * Somebody else has changed the rights, or a column (decision 0031, section 6): the table goes, whatever the person is
   * doing in it, and another one comes in its place. They are in no cell of that.
   */
  async #renewed(isInText = false, isInCard = false): Promise<void> {
    const next = LATER[this.#rollView(LATER.length)] ?? VIEW
    this.#note(`the table is read anew, with ${String(next.columns.length)} columns`)
    total[isInText ? 'renewedInText' : 'renewed'] += 1
    const wasIn = query('[role="grid"]').contains(document.activeElement)
    const order = this.#order
    this.#orders = [order]
    this.#woods.tableGoes()
    if (this.#rollView(2) === 0) await this.#names.answer()
    this.#check()
    this.#arranged()
    this.#woods.tableComes(this.#create === undefined ? next : { ...next, create: this.#create })
    this.#end_ = next.columns.some(({ path }) => path === 'guard') ? GUARD : LAST
    this.#place = null
    this.#waits = null
    this.#isRefused = false
    if (this.#cell() !== null || box() !== null) this.#fail('in a cell of the new table')
    this.#isNew = true
    // The keys lead on from the first column, the number: nobody writes in that.
    this.#column = 0
    if (wasIn && document.activeElement !== query('[role="grid"]'))
      this.#fail('they were in the table, and are not in the new one')
    this.#look()
    // Until then the row under the list is the only one there is (new-rows-random.test.tsx).
    if (this.#create !== undefined || this.#rollView(2) === 0) await this.#woods.answerRows()
    // It has stayed in sight while the others came over it.
    if (this.#create !== undefined) scrollBy({ top: 0 })
    this.#look()
    // Whoever was elsewhere goes on with a press.
    if (!wasIn && !isInText && !isInCard) await this.#click()
  }

  /**
   * It was the card that somebody has arranged anew (decision 0032, 7c): some values have no place on it by now. What was
   * typed into them is where it was: `#isKept` and the end ask for it as for any other.
   */
  #arranged(): void {
    if (!this.#isBesideCard || this.#rollArranged(2) === 0) return
    const hidden = ['note', 'last', 'bark'].filter(() => this.#rollArranged(2) === 0)
    this.#note(`the card is arranged without ${hidden.join(', ') || 'nothing'}`)
    const { cellAt } = this.#woods.writes.seen()
    const isTyped = this.#tokens.some(
      ({ isInCard, trees, column, text }) =>
        isInCard === true &&
        hidden.includes(FIELD[column] ?? '') &&
        (box()?.value === text ||
          this.#listed().includes(text) ||
          cellAt(`tree-${String(trees[0])}`, { field: FIELD[column] ?? '' })?.text === text),
    )
    if (isTyped) total.hidden += 1
    arrangeCard(hidden)
  }

  /** What nobody in the table has asked for. */
  async #happens(): Promise<void> {
    const wasOpen = box() !== null
    if (this.#roll(3) === 0) await this.#names.answer()
    await this.#one(this.#roll(13))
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
      const more = Array.from({ length: 1 + this.#roll(5) }, () => (this.#spare += 1))
      this.#note(`${String(more.length)} trees above`)
      this.#change([...more, ...this.#order].slice(0, TOTAL))
    } else if (what === 11) this.#moveTogether()
    else if (what === 12) this.#putBetween()
    else this.#list()
  }
  /** Some that stand side by side go to another place, as when the number they begin with is put right. */
  #moveTogether(): void {
    const order = [...this.#order]
    const row = Math.max(0, this.#rowOf(this.#cell()))
    const size = 2 + this.#roll(11)
    const from = Math.max(0, row - this.#roll(size + 2))
    const moved = order.splice(from, size)
    const to = this.#roll(2) === 0 ? this.#roll(TOTAL) : Math.max(0, from + this.#roll(60) - 30)
    this.#note(`${String(moved.length)} trees from ${String(from)} to ${String(to)}`)
    order.splice(Math.min(to, order.length), 0, ...moved)
    this.#change(order)
  }
  /** One comes in between those that were written last. */
  #putBetween(): void {
    const order = [...this.#order]
    const last = this.#woods.sent.at(-1 - this.#roll(3))?.record.slice('tree-'.length)
    const row = order.indexOf(Number(last ?? -1))
    this.#note(`a tree under row ${String(row)}`)
    order.splice(row + 1, 0, (this.#spare += 1))
    this.#change(order.slice(0, TOTAL))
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
  }
  #change(order: number[]): void {
    this.#orders.push(order)
    this.#everyOrder.push(order)
    // Others tell nobody: it is seen with the next page.
    if (this.#roll(2) === 0) this.#again()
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

  /** The card of the page is there, and no panel of the history. */
  besideCard(): void {
    this.#isBesideCard = true
  }

  /** Before that the focus is nowhere in the table. */
  async begin(): Promise<void> {
    this.#woods.listLater(TOTAL, (row) => this.#order[row] ?? row)
    await this.#woods.answerRows()
    await this.#press(2, NOTE + 1, 'mouse', true)
  }
  async step(): Promise<void> {
    if (this.#rollUndo(8) === 0) await this.#undo()
    if (this.#rollView(20) === 0) await this.#renewed()
    const isPutRight = this.#rollAgain(6)
    if (isPutRight === 0) await this.#loseAndGo()
    else if (isPutRight < 3) await this.#go()
    if (this.#rollUndo(8) === 0) await this.#menu()
    if (this.#isBesideCard && this.#rollCard(6) === 0) await this.#card()
    const what = this.#roll(30)
    if (what > 27) await this.#history()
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
    const listed = this.#listed()
    for (const [i, token] of this.#tokens.entries()) {
      const { text, trees, column, said } = token
      const isOver = this.#tokens
        .slice(i + 1)
        .some(
          (later) => later.column === column && later.trees.some((tree) => trees.includes(tree)),
        )
      const isKnown =
        saved.some((one) => typeof one === 'string' && one.includes(text)) ||
        token.isDropped ||
        isOver ||
        open.includes(text) ||
        listed.some((one) => one !== '' && (text.startsWith(one) || one.includes(text))) ||
        (token.isInCard !== true &&
          said.some(
            (one) => one.includes(text) || /“[^”]*M|Hiçbir hücrede|alınm|yükleniyordu/.test(one),
          ))
      if (!isKnown) this.#fail(`${text} is nowhere, and nothing was said`)
    }
  }
}

/** TYPING_RUNS=400 for a long run, and TYPING_FROM=1000 for others than those. */
const RUNS = Number(process.env['TYPING_RUNS'] ?? 24)
const FROM = Number(process.env['TYPING_FROM'] ?? 1)
/**
 * Runs that have come across something. 45: "Hücreye git" pressed again and again, and a box that took letters from then on
 * and wrote none, as in run 70014 before these steps were here.
 */
const FOUND = [45]
const SEEDS = [...new Set([...Array.from({ length: RUNS }, (_, i) => i + FROM), ...FOUND])]
const STEPS = 25
const NEW = 'only here'

describe('typing goes whole to the cells it is for, or nowhere from where it was let go of', () => {
  it.each([
    ...SEEDS.map((seed) => [seed, 'with the history on its card'] as const),
    ...SEEDS.map((seed) => [seed, 'with a card beside it'] as const),
  ])('whatever happens meanwhile (%i, the table %s)', async (seed, how) => {
    const isBesideCard = how === 'with a card beside it'
    const roll = dice(seed)
    const isKitThere = seed % 4 !== 0
    const order = Array.from({ length: TOTAL }, (_, row) => row)
    const names = new Names()
    // Of the last ones: under the list stands a new row that cannot be saved, and moves with every change of it.
    const hasNewRow = seed > 16 && isKitThere
    const create = { label: {}, carry: [], preset: [] }
    const past = new Past()
    const read = past.ask(() => woods)
    const woods: Woods = await openWoods({
      ...{ total: TOTAL, names: names.client, applied, writable },
      ...{ view: hasNewRow ? { ...VIEW, create } : VIEW },
      refusesNew: () => ({ code: 'key_taken' }),
      ...(isKitThere ? {} : { kitLater: true }),
      ...cardBeside({ ask: read, ...(isBesideCard ? { rowOf: (n) => woods.rowAtServer(n) } : {}) }),
      panel: {
        ...{ wasInRef: { current: null }, looseRef: { current: null } },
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
    const person = new Person(
      woods,
      names,
      past,
      roll,
      dice(seed + 500),
      dice(seed + 900),
      dice(seed + 1_300),
      dice(seed + 1_700),
      dice(seed + 2_100),
      order,
      isKitThere,
      hasNewRow ? create : undefined,
    )
    if (isBesideCard) person.besideCard()
    await person.begin()
    for (let i = 0; i < STEPS; i += 1) await person.step()
    await person.finish()
    if (hasNewRow) {
      scrollBy({ top: parseFloat(query('.grid-body').style.height) })
      const rows = all('.grid-row.is-new').map((one) => one.textContent)
      expect(rows).toEqual([expect.stringContaining(NEW)])
    }
  })
  // A few of them alone need not come across everything.
  it.skipIf(RUNS < 24)(
    'and what opens a cell was pressed twice, and in the middle of a text',
    () => {
      if (Object.values(total).includes(0)) throw new Error(JSON.stringify(total))
    },
  )
  it.skipIf(RUNS < 24)('and a box of the card was left in every way there is', () => {
    expect(CARD_WAYS.filter((way) => !inCards.has(way))).toEqual([])
  })
})
