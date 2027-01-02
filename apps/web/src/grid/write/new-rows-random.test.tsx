import { act } from 'react'
import { afterEach, beforeEach, describe, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import {
  all,
  click,
  hand,
  passHold,
  press,
  query,
  resizeGrid,
  scrollBy,
  setupGrid,
} from '../test-support.tsx'
import type { GridColumn, GridView, Label } from '../types.ts'
import { unsavedOf } from './problem-lines.ts'
import { LISTS, PLANTING, type Option } from './test-groups.tsx'
import { isHeldByGone } from './test-gone.ts'
import { lines, pressIn } from './test-new-rows.ts'
import {
  NOTHING_NEAR,
  openingServer,
  openingView,
  openTable,
  PLOT_OPENS_GIVING,
  type OpeningTable,
} from './test-opening.tsx'
import { box, noTrees, placeOf, settle, typeInto, type Opened } from './test-table.tsx'
import { createLocks, createStorage, failure } from './test-writes.ts'

// Somebody fills in rows under a list (decision 0024, section 5): opens them, types into any of them, changes the
// drawing, goes on with Enter and Tab, throws one away, while the list grows and becomes another one, the connection
// goes, numbers are taken and the page is loaded again. These hold whatever happens:
// - what is saved of a row is what stood in it on the screen when the person last did something in it, cell by cell,
//   and it is saved once: no answer takes a value away that came along, or brings one back;
// - no row is opened while something wrong stands in it that came along;
// - what is done in one row changes nothing in another one;
// - nothing is saved with the parcel or the height of another plot;
// - a row in which something was typed is saved, or it is still there and said not to be;
// - where the plot says how high its trees are, that is saved, but for what they have typed there (section 5.1); so also
//   where it was typed in the window the plot was opened in;
// - in a table filtered by a plot the button brings the parcel of the row before along if that is of the same plot, and
//   else none;
// - what the server writes by itself is sent only when somebody has typed it, and then it is sent;
// - a plot or a parcel no record has is opened from under the table, by them or by somebody else, once; closed again,
//   nothing has changed; and nobody is moved by any of it (section 10);
// - a column that is taken away meanwhile keeps no row from being saved: what they had typed there is listed by itself,
//   and nothing else goes with it;
// - a guard is saved in the place they were typed into, once, and only while that is called what it was called then, or
//   what they have agreed to since; and one that is not saved is told or still waits (decision 0031, K87);
// - no record is deleted that they have not said yes to, and one that is looks so (decision 0029, section 3).

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})
vi.setConfig({ testTimeout: 60_000 })

const NAMES = ['Ağaç no', 'Tür', 'Boy', 'Bölge', 'Parsel'] as const
type Name = (typeof NAMES)[number]
const FIELDS: Readonly<Record<Name, string>> = {
  ...{ 'Ağaç no': 'tree_no', Tür: 'species', Boy: 'height', Bölge: 'plot_of', Parsel: 'plot' },
}
const KEPT = new Set(['grove', 'line', ...Object.values(FIELDS)])
const VIEW: GridView = {
  ...PLANTING,
  columns: PLANTING.columns
    .filter(({ path }) => KEPT.has(path))
    .map(({ write, ...column }) =>
      write === undefined
        ? column
        : { ...column, write: { ...write, required: write.required || column.path === 'species' } },
    ),
  create: {
    label: {},
    carry: [{ path: 'species' }, { path: 'plot_of', with: ['plot', 'height'] }],
    next: 'tree_no',
    preset: [],
  },
}

/** Every second time the server has defaults, and a rule that writes over one that nobody has typed. */
const DEFAULTS = { species: 'pine', height: 50 } as const
const RULED = 60
const WITH_DEFAULTS: GridView = {
  ...VIEW,
  create: {
    label: {},
    carry: [{ path: 'species' }, { path: 'plot_of', with: ['plot'] }],
    ...{ next: 'tree_no', byRule: ['height'] },
    preset: Object.entries(DEFAULTS).map(([path, value]) => ({ path, value })),
  },
}
/** Or a plot says how high its trees are (section 5.1). */
const GIVING: GridView = {
  ...VIEW,
  create: {
    label: {},
    carry: [
      { path: 'species' },
      {
        ...{ path: 'plot_of', with: ['plot', 'height'] },
        gives: [{ path: 'height', from: 'tall' }],
      },
    ],
    ...{ next: 'tree_no', preset: [] },
  },
}
/** Heights that are typed go up to this; those of the plots lie over it. */
const MOST_TYPED = 199
/** By what it is called; B-2 says nothing, and B-9 what was typed when it was opened. */
const TALL: Readonly<Record<string, number>> = { 'B-1': 501 }
const tallIn = (one: Option | undefined): number | undefined =>
  (one?.gives as { readonly tall?: number } | undefined)?.tall ?? TALL[one?.label ?? '']
type World = 'plain' | 'defaults' | 'giving'
const VIEWS: Readonly<Record<World, GridView>> = {
  ...{ plain: VIEW, defaults: WITH_DEFAULTS, giving: GIVING },
}
/** What the two places of the guards may be called. */
const PLACE_NAMES = ['Kapı', 'Köprü', 'Gece'].map((tr): Label => ({ tr, en: `${tr} en` }))
type PlacesCalled = readonly [Label, Label]
const placesIn = (called: PlacesCalled): readonly GridColumn[] =>
  PLANTING.columns
    .filter(({ path }) => path.startsWith('guards['))
    .map((column, slot) => {
      const name = called[slot] ?? {}
      return { ...column, name, label: name }
    })
/** A guard that was typed into a new row: another one each time, so that each is known again wherever it stands. */
interface Guard {
  readonly id: string
  readonly text: string
  readonly row: string
  readonly slot: number
  /** The names it may be saved under. */
  readonly names: Set<string | undefined>
  isTaken: boolean
  isLeft: boolean
}
interface SetGuard {
  readonly slot: number
  readonly id: string | null
  readonly name?: Label
}
const guardsOf = (changes: object): readonly SetGuard[] =>
  (changes as { readonly guards?: { readonly set?: readonly SetGuard[] } }).guards?.set ?? []

/** The same request once more has the same body, but for what a place is called: they may have agreed to its new name. */
const bodyOf = (id: string, values: object): string => {
  const set = guardsOf(values).map(({ slot, id: guard }) => [slot, guard])
  return JSON.stringify([id, { ...values, ...(set.length === 0 ? {} : { guards: set }) }])
}

const isRuled = (values: Opened['values']): boolean =>
  (values['plot_of'] as { readonly id?: string } | undefined)?.id === 'b2'

const UNNAMED = 'Listeden seçtiğiniz kayıt'

interface Shown {
  readonly text: string
  readonly isRefused: boolean
  /** It is asked about: no record has that number. */
  readonly isAsked: boolean
  readonly isOpen: boolean
  readonly isCarried: boolean
  /** Its column is gone, and it is listed by itself: with the row it goes no more. */
  readonly isApart: boolean
}
type Row = Readonly<Record<Name, Shown>>
/** By the ids of the new rows, in their order. */
type Screen = ReadonlyMap<string, Row>

function dice(seed: number): (sides: number) => number {
  let state = seed * 7919 + 17
  return (sides) => {
    state = (state * 48_271) % 2_147_483_647
    return state % sides
  }
}
/** What was opened since, by field; another one for each run. */
let added = new Map<string, readonly Option[]>()
const listOf = (field: string): readonly Option[] => [
  ...(LISTS[field] ?? []),
  ...(added.get(field) ?? []),
]
const labelIn = (field: string, id: unknown): string =>
  listOf(field).find((one) => one.id === id)?.label ?? `? ${String(id)}`
/** What a request says of a cell, as the table would write it. */
function textOf(name: Name, value: unknown): string {
  if (value === undefined || value === null) return ''
  if (name === 'Bölge' || name === 'Parsel')
    return labelIn(FIELDS[name], (value as { readonly id: unknown }).id)
  if (name === 'Tür') return value === 'oak' ? 'Meşe' : 'Çam'
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '?'
}

function fillIn(box_: HTMLInputElement | HTMLSelectElement, value: string): void {
  const isList = box_ instanceof HTMLSelectElement
  const { prototype } = isList ? HTMLSelectElement : HTMLInputElement
  act(() => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(box_, value)
    box_.dispatchEvent(new Event(isList ? 'change' : 'input', { bubbles: true }))
  })
}

class Planter {
  #woods!: OpeningTable
  /** The records that can be opened from the table: at the server, whatever page they are on. */
  readonly #made: ReturnType<typeof openingServer>
  readonly #rollOpen: (sides: number) => number
  readonly #roll: (sides: number) => number
  readonly #rollUndo: (sides: number) => number
  readonly #trail: string[] = []
  readonly #tab = { storage: createStorage(), locks: createLocks() }
  readonly #kept = noTrees()
  /** At the server, by id. */
  readonly #saved = new Map<string, Opened['values']>()
  /** Of rows in which something was typed, or was said to be meant with Enter. */
  readonly #begun = new Set<string>()
  readonly #accepted = new Set<string>()
  /** Cells of rows in which something they have typed stands. */
  readonly #typed = new Set<string>()
  /** The row with the box in which something was typed. */
  #typing: string | null = null
  /** As the row was on the screen when they last did something in it. */
  readonly #meant = new Map<string, Row>()
  readonly #dropped = new Set<string>()
  readonly #requests = new Map<string, string>()
  #before: Screen = new Map()
  /** What stood in the cell that is open, until it was opened: that was typed and left, and goes meanwhile. */
  readonly #under = new Map<string, Shown>()
  /** What could be read there last: a text that cannot be is listed, and does not take back what waits. */
  readonly #readable = new Map<string, Shown>()
  /**
   * What they have typed into a cell and left there, one after the other. Each of them may be saved in its turn: a rule
   * goes by what stood there when something else of the row was typed in between (decision 0030, 4a).
   */
  readonly #turns = new Map<string, string[]>()
  /** Of rows that are in the list by now. */
  readonly #last = new Map<string, Row>()
  #held: (() => void)[] = []
  #openings = 0
  #changes = 0
  #total = 20
  #serial = 0
  #isSlow = false
  /** Columns that were taken away since, by their fields. */
  readonly #gone = new Set<string>()
  /** Records they have said yes to, each once for each time it is deleted. */
  #agreed: readonly string[] = []
  #moves = 0
  #undoings = 0
  /** Cells of which they were told that what they had typed there is undone, since anybody has looked. */
  readonly #takenBack = new Set<string>()
  counts = {
    ...{ led: 0, asked: 0 },
    ...{ saved: 0, refused: 0, loaded: 0, undone: 0, deleted: 0, back: 0, linked: 0, chosen: 0 },
    ...{ given: 0, over: 0, apart: 0 },
    ...{ guards: 0, renamed: 0, refusedPlaces: 0, agreed: 0, left: 0, lost: 0 },
  }

  readonly #world: World
  /** The table shows only the trees of B-1. */
  readonly #isFiltered: boolean
  readonly #hasDefaults: boolean
  /** Null: no column is taken away. */
  readonly #rollGone: ((sides: number) => number) | null
  /** Null: there are no places. */
  readonly #rollPlaces: ((sides: number) => number) | null
  /** What the places are called at the server, and in the table. */
  #called: PlacesCalled = [PLACE_NAMES[0] ?? {}, PLACE_NAMES[1] ?? {}]
  #read = this.#called
  readonly #guards: Guard[] = []
  /** Cells of what came along, which stand empty while that is looked up once more. */
  readonly #blank = new Set<string>()
  /** By row: which plot is known to be in it last. */
  readonly #plots = new Map<string, unknown>()
  /**
   * By row: the height that came along with a plot of which only the id was known, until they typed a plot over it. It
   * goes until that one is known, and stands there again if it was the same (goes-with.ts, drafts.ts).
   */
  readonly #heights = new Map<string, { readonly text: string; readonly plot: string }>()
  /** What the server has seen that must not be. */
  readonly #wrong: string[] = []

  /** `rollUndo`: what else happens does not hang on whether anything was undone. */
  constructor(
    roll: (sides: number) => number,
    rollUndo: (sides: number) => number,
    rollOpen: (sides: number) => number,
    world: World,
    isFiltered: boolean,
    rollGone: ((sides: number) => number) | null = null,
    rollPlaces: ((sides: number) => number) | null = null,
  ) {
    this.#rollPlaces = rollPlaces
    this.#rollGone = rollGone
    added = new Map()
    this.#isFiltered = isFiltered
    this.#made = openingServer(added)
    this.#rollOpen = rollOpen
    this.#roll = roll
    this.#rollUndo = rollUndo
    this.#world = world
    this.#hasDefaults = world === 'defaults'
  }
  #note(what: string): void {
    this.#trail.push(what)
  }
  #fail(what: string): never {
    const screen = [...this.#screen()].map(
      ([id, row]) => `${id}: ${NAMES.map((name) => row[name].text).join(' | ')}`,
    )
    throw new Error(
      [what, ...this.#trail.slice(-Number(process.env['TRAIL'] ?? 25)), ...screen].join('\n  '),
    )
  }
  #wait(): Promise<void> {
    if (!this.#isSlow) return Promise.resolve()
    return new Promise((resolve) => {
      this.#held.push(resolve)
    })
  }

  #view(): GridView {
    const view = VIEWS[this.#world]
    return openingView({
      view:
        this.#rollPlaces === null
          ? view
          : { ...view, columns: [...view.columns, ...placesIn(this.#read)] },
      ...(this.#world === 'giving' ? { plot: PLOT_OPENS_GIVING } : {}),
    })
  }
  async open(): Promise<void> {
    this.#read = this.#called
    this.#openings = 0
    this.#changes = 0
    this.#moves = 0
    this.#undoings = 0
    this.#woods = await openTable({
      made: this.#made,
      ...{
        view: this.#view(),
        gives: (one) => {
          const tall = this.#world === 'giving' ? tallIn(one) : undefined
          return tall === undefined ? undefined : { tall }
        },
        ...(this.#isFiltered ? { given: { plot_of: 'b1' } } : {}),
        total: this.#total,
        tab: this.#tab,
        kept: this.#kept,
      },
      ruled: (values, said) =>
        this.#hasDefaults && said['height'] === undefined && isRuled(said)
          ? { ...values, height: RULED }
          : values,
      beforeNames: () => this.#wait(),
      beforeNew: () => this.#wait(),
      refusesNew: (values, id) =>
        this.#unknown(values) ??
        this.#misfit(values) ??
        this.#refusal(values, id) ??
        this.#take(values),
      refuses: (changes, before) =>
        this.#unknown(changes) ??
        this.#misfit(changes as Opened['values'], before) ??
        this.#take(changes),
    })
    this.#hearUndone()
    // All of it is drawn.
    resizeGrid({ height: 6_000, width: 4_000 })
    await settle()
    this.#before = this.#screen()
  }
  /** A press may have waited for the connection, and its row is in the list by then: no screen shows what it has done. */
  #hearUndone(): void {
    const { writes } = this.#woods
    let heard: string | null = null
    writes.subscribe(() => {
      const { notice } = writes.seen().undoIn(VIEW.id)
      if (notice === null || notice.id === heard) return
      heard = notice.id
      const { way, record } = notice
      if (way !== 'undo' || record === null) return
      for (const { spot } of notice.done) {
        const name = NAMES.find((one) => FIELDS[one] === spot.field)
        if (name !== undefined) this.#takenBack.add(`${record} ${name}`)
      }
    })
  }
  /** What a request says of the places: refused with the names it does not know, or saved with all the rest. */
  #take(changes: object): object | undefined {
    const set = guardsOf(changes)
    const fields = set.flatMap(({ slot, name }, index) =>
      name?.en === this.#called[slot]?.en ? [] : [{ path: 'guards', index, code: 'place_renamed' }],
    )
    if (fields.length > 0) {
      this.counts.refusedPlaces += 1
      return { code: 'validation_failed', recordRefusal: { fields } }
    }
    for (const { slot, id } of set) {
      const guard = this.#guards.find((one) => one.id === id)
      const now = this.#called[slot]?.en
      if (guard === undefined) continue
      const { text, isTaken, isLeft, names } = guard
      // Not thrown here: the queue would take it for a request without an answer.
      if (guard.slot !== slot) this.#wrong.push(`${text} is saved in place ${String(slot)}`)
      if (isTaken) this.#wrong.push(`${text} is saved twice`)
      if (isLeft) this.#wrong.push(`${text} is saved, and was left`)
      if (!names.has(now)) this.#wrong.push(`${text} is saved under ${String(now)}`)
      guard.isTaken = true
      this.counts.guards += 1
    }
    return undefined
  }
  /** Somebody else gives the places other names, or lets the two change theirs. */
  #rename(): void {
    const [first, second] = this.#called
    const third = PLACE_NAMES.find((one) => one !== first && one !== second) ?? first
    this.#called = (
      [
        [second, first],
        [third, second],
        [first, third],
      ] as const
    )[this.#rollPlaces?.(3) ?? 0] ?? [second, first]
    this.#note(`the places are ${this.#called.map(({ tr }) => tr).join(' and ')}`)
    this.counts.renamed += 1
  }
  /** The table is taken away and is there again, with the names of now. */
  async #readNames(): Promise<void> {
    if (box() !== null) await this.#key('Tab')
    for (const { id } of this.#woods.opened) this.#noteSaved(id)
    this.#note('the table is read again')
    this.#read = this.#called
    this.#woods.tableGoes()
    this.#woods.tableComes(this.#view())
    await settle()
    await this.#woods.answerRows()
    resizeGrid({ height: 6_000, width: 4_000 })
    await settle()
    this.#look()
  }
  /** What was typed last into a place, and was not left. */
  #lastGuards(): readonly Guard[] {
    return this.#guards.filter(
      ({ row, slot, isLeft }, i) =>
        !isLeft && !this.#guards.slice(i + 1).some((one) => one.row === row && one.slot === slot),
    )
  }
  /** Not wanted any more, by what they have pressed. */
  #leave(guards: readonly Guard[]): void {
    for (const guard of guards) {
      guard.isLeft = true
      // With the last thing that was typed into it the row goes as well.
      const isTyped = NAMES.some((name) => this.#typed.has(`${guard.row} ${name}`))
      if (!isTyped && !this.#isPosted(guard.row) && !this.#accepted.has(guard.row))
        this.#begun.delete(guard.row)
    }
  }
  #isPosted(id: string): boolean {
    return this.#lastGuards().some(({ row }) => row === id)
  }
  /** A whole row with both guards is on its way, its answer is lost, and the places have other names by then. */
  async #loseRow(): Promise<void> {
    if (box() !== null) await this.#key('Tab')
    this.#isSlow = false
    this.#woods.answer = null
    await this.#answer()
    await this.#add()
    const row = this.#own()
    this.#serial += 1
    for (const [name, text] of [
      ['Ağaç no', `L${String(this.#serial)}`],
      ['Tür', 'Meşe'],
      ['Bölge', 'B-2'],
    ] as const) {
      const at = [...this.#screen().keys()].indexOf(row ?? '')
      const place = `[data-column="${String(placeOf(name))}"]`
      const cell = all('.grid-row.is-new')[at]?.querySelector(place)
      if (row === null || cell == null) return
      await this.#do(`a press on ${name} of ${row}`, () => {
        this.#press(cell)
      })
      await this.#do(`${name} ${text}`, () => {
        if (box() === null) press(text.slice(0, 1))
        typeInto(text)
        this.#typing = row
      })
      await this.#key('Tab')
    }
    const first = this.#rollPlaces?.(2) ?? 0
    await this.#post(row, first)
    await this.#post(row, 1 - first)
    this.#note('no connection')
    this.#woods.answer = { code: 'network_error' }
    const sent = this.#woods.opened.length
    await this.#do('a press on the list', () => {
      this.#press(this.#listed())
    })
    if (this.#woods.opened.slice(sent).some(({ id }) => id === row)) this.counts.lost += 1
    this.#rename()
    await this.#readNames()
    if (this.#rollPlaces?.(2) === 0) {
      this.#rename()
      await this.#readNames()
    }
  }
  /** A guard is typed into one of the new rows. */
  async #post(into: string | null = null, inPlace?: number): Promise<void> {
    const roll = this.#rollPlaces
    if (roll === null) return
    // Into a row that is told they go from cell to cell: with Tab they might leave it.
    if (box() !== null && into === null) await this.#key('Tab')
    const rows = [...this.#screen().keys()]
    const at = into === null ? roll(Math.max(1, rows.length)) : rows.indexOf(into)
    const [row, slot] = [rows[at], inPlace ?? roll(2)]
    const place = String(placeOf(this.#read[slot]?.['tr'] ?? ''))
    const cell = all('.grid-row.is-new')[at]?.querySelector(`[data-column="${place}"]`)
    if (row === undefined || cell == null) return
    await this.#do(`a press on place ${String(slot)} of ${row}`, () => {
      this.#press(cell)
    })
    if (this.#own() !== row) return
    const n = String(this.#guards.length)
    const [id, text] = [`guard-${n}`, `N-${n}`]
    added.set('guards', [...(added.get('guards') ?? []), { id, label: text }])
    const names = new Set([this.#read[slot]?.['en']])
    this.#guards.push({ id, text, row, slot, names, isTaken: false, isLeft: false })
    await this.#do(`guard ${text}`, () => {
      press('N')
      if (box() === null) this.#fail('the place did not open')
      typeInto(text)
      this.#typing = row
    })
    if (into === null) await this.#key(roll(2) === 0 ? 'Tab' : 'Enter')
  }
  /** Of a place that is asked about they save it all the same, or leave it: with the buttons of the list. */
  async #answerPlaces(isSure = false): Promise<void> {
    if (box() !== null) await this.#key('Tab')
    const { writes } = this.#woods
    const { problems } = writes.seen()
    const one = problems.find(({ cells }) =>
      cells.some(({ trouble }) => trouble?.code === 'place_renamed'),
    )
    if (one === undefined) return
    if (one.cells.some(({ isUnread }) => isUnread === true)) {
      await this.#readNames()
      return
    }
    // Over them the numbers stand that no record has. Of a row that may be there each place has a line.
    const over = writes.missing().length
    const own = unsavedOf(writes).lines.flatMap(({ problem }, at) =>
      problem.id === one.id ? [over + at] : [],
    )
    const drawn = lines()
    const read = own.map((at) => drawn[at] ?? '').join(' ')
    if (!read.includes('Yine de kaydet')) this.#fail(`no button beside ${read}`)
    const isRow = one.kind === 'create'
    const isYes = isRow || isSure || this.#rollPlaces?.(4) !== 0
    if (isYes) {
      this.counts.agreed += 1
      for (const { text, trouble, renamedTo: now } of one.cells) {
        const guard = this.#guards.find((posted) => posted.text === text)
        // They agree to what they read there, and to nothing else.
        const isRead = read.includes(text) && read.includes(`→ ${now?.['tr'] ?? ''}.`)
        if (trouble?.code === 'place_renamed' && isRead) guard?.names.add(now?.['en'])
      }
    } else {
      this.counts.left += 1
      this.#leave(
        this.#guards.filter(
          ({ row, text }) => row === one.record && one.cells.some((cell) => cell.text === text),
        ),
      )
    }
    await this.#do(`${isYes ? 'saved all the same' : 'left'}: ${one.record}`, () => {
      pressIn(own[0] ?? -1, isYes ? 'Yine de kaydet' : 'Sil')
    })
    const button = document.querySelector<HTMLElement>('.write-problems[aria-expanded="true"]')
    if (button !== null) click(button)
  }
  async #inPlaces(): Promise<void> {
    const what = this.#rollPlaces?.(12) ?? 12
    if (what < 4) await this.#post()
    else if (what < 6) this.#rename()
    else if (what === 6) await this.#readNames()
    else if (what < 9) await this.#answerPlaces()
    else if (what === 9 && this.#rollPlaces?.(3) === 0) await this.#loseRow()
  }
  /** Each stands at the server, or is told, or waits in its row; of two in one place the later one. */
  #checkGuards(): void {
    const { writes, rowAtServer, numberOf } = this.#woods
    const { problems, newRows } = writes.seen()
    for (const { id, text, row, slot } of this.#lastGuards()) {
      if (this.#dropped.has(row)) continue
      const isWaiting =
        writes.seen().cellAt(row, { field: 'guards', slot })?.text === text ||
        [...problems, ...newRows].some(
          ({ record, cells }) => record === row && cells.some((cell) => cell.text === text),
        )
      const at = numberOf(row)
      const there = Number.isNaN(at) ? undefined : rowAtServer(at).values['guards']
      const { items = [] } = (there ?? {}) as {
        readonly items?: readonly { readonly id: string; readonly slot: number }[]
      }
      const isSaved = items.some((one) => one.id === id && one.slot === slot)
      if (!isSaved && !isWaiting) this.#fail(`${text} of ${row} is lost`)
    }
  }
  #unknown(changes: object): object | undefined {
    const fields = Object.keys(changes)
      .filter((field) => this.#gone.has(field))
      .map((path) => ({ path, code: 'unknown_field' }))
    return fields.length === 0 ? undefined : { code: 'unknown_field', recordRefusal: { fields } }
  }
  #isGone(name: Name): boolean {
    return this.#gone.has(FIELDS[name])
  }
  /** A column is taken away. The table is still drawn with it: nobody has told this page yet. */
  #takeAway(): void {
    const field = ['height', 'species'][this.#rollGone?.(2) ?? 0] ?? 'height'
    this.#gone.add(field)
    this.#note(`the column ${field} is taken away`)
  }
  /** What they have typed in a column that is gone is at the server, or it is listed, or it waits in a row that is. */
  #checkApart(): void {
    const { writes, rowAtServer, numberOf } = this.#woods
    const { problems, newRows } = writes.seen()
    for (const cell of this.#typed) {
      const name = NAMES.find((one) => cell.endsWith(` ${one}`))
      const id = name === undefined ? '' : cell.slice(0, -name.length - 1)
      if (name === undefined || !this.#isGone(name) || this.#dropped.has(id)) continue
      const text = this.#last.get(id)?.[name].text ?? ''
      const isListed = problems.some(
        ({ record, cells }) =>
          record === id &&
          cells.some(
            (one) =>
              one.spot.field === FIELDS[name] &&
              (one.value === undefined ? one.text : textOf(name, one.value)) === text,
          ),
      )
      if (isListed) this.counts.apart += 1
      const at = numberOf(id)
      const isSaved =
        !Number.isNaN(at) && textOf(name, rowAtServer(at).values[FIELDS[name]]) === text
      // Something else keeps the row from being saved: it stands in it still.
      const row = newRows.find(({ record, openedAt }) => record === id && openedAt === null)
      const isWaiting = row?.cells.some(
        ({ spot, value }) => spot.field === FIELDS[name] && textOf(name, value) === text,
      )
      if (!isListed && !isSaved && isWaiting !== true)
        this.#fail(`${name} ${text} of ${id} is lost`)
    }
  }
  /** A parcel is of its plot, whoever has typed it. */
  #misfit(changes: Opened['values'], before: Opened['values'] = {}): object | undefined {
    const [plot, ground] = ['plot', 'plot_of'].map((field) => {
      const value = (Object.hasOwn(changes, field) ? changes : before)[field] as {
        readonly id?: string
        readonly items?: readonly { readonly id: string }[]
      } | null
      return value?.id ?? value?.items?.[0]?.id
    })
    const of = listOf('plot').find(({ id }) => id === plot)?.of
    if (of === undefined || of === ground) return undefined
    const fields = ['plot', 'plot_of'].map((path) => ({ path, code: 'link_mismatch' }))
    return { code: 'validation_failed', recordRefusal: { fields } }
  }
  #refusal(values: Opened['values'], id: string): { code: 'key_taken' } | undefined {
    const numberOf = (one: Opened['values']): string =>
      JSON.stringify([one['plot_of'], one['plot'] ?? null, one['tree_no']])
    // Its own number is not taken: the answer was lost, and it is asked for once more.
    const isTaken = [...this.#saved].some(
      ([other, one]) => other !== id && numberOf(one) === numberOf(values),
    )
    if (isTaken) this.counts.refused += 1
    return isTaken ? { code: 'key_taken' } : undefined
  }

  #screen(): Screen {
    // There is room for all of it, so a browser never scrolls it: else a row above would not be drawn.
    if (query('.grid-scroller').scrollTop !== 0) scrollBy({ top: 0 })
    const drawn = all('.grid-row.is-new')
    const ids = this.#woods.under().map(({ id }) => id)
    // By their places they are told apart: one that is not drawn would give its name to the next.
    if (drawn.length !== ids.length)
      throw new Error(`${String(drawn.length)} of ${String(ids.length)} new rows are drawn`)
    /** Also of a wrong one, which is drawn as such. */
    const isIn = (record: string | undefined, name: Name, what: 'isCarried' | 'isApart'): boolean =>
      record !== undefined &&
      this.#woods.writes.seen().cellAt(record, { field: FIELDS[name] })?.[what] === true
    return new Map(
      drawn.map((row, i): [string, Row] => {
        const cells = NAMES.map((name) => {
          const cell = row.querySelector<HTMLElement>(`[data-column="${String(placeOf(name))}"]`)
          const open = cell?.querySelector<HTMLInputElement>('.cell-box')
          const drawnText = (cell?.textContent ?? '').replace(/^Kaydedildi | Silindi$/g, '')
          // A number that is asked about has a sign behind it.
          const isAsked = cell?.classList.contains('is-asks') === true
          const said = open?.value ?? (isAsked ? drawnText.replace(/\?$/, '') : drawnText)
          const text = said.replace(/ m$/, '')
          const isRefused = isAsked || cell?.classList.contains('is-refused') === true
          return [
            name,
            {
              ...{ text, isRefused, isAsked, isOpen: open != null },
              isCarried: isIn(ids[i], name, 'isCarried'),
              isApart: isIn(ids[i], name, 'isApart'),
            },
          ] as const
        })
        return [ids[i] ?? '?', Object.fromEntries(cells) as unknown as Row]
      }),
    )
  }

  /** Whether that stood in the row, before or after what has just happened. */
  #stood(id: string, name: Name, value: unknown, now: Screen): boolean {
    const said = textOf(name, value)
    return [this.#before, now, this.#last].some((screen) =>
      this.#isSaid(screen.get(id)?.[name], said),
    )
  }
  #isSaid(cell: Shown | undefined, said: string): boolean {
    if (cell === undefined) return false
    // Its name is still asked for, on a page that was loaded again.
    if (cell.text === UNNAMED) return said !== ''
    return cell.isRefused ? said === '' : cell.text === said
  }
  /** Whether that stood there before the box was opened that is open now: the text in it is not meant yet. */
  #stoodUnder(id: string, name: Name, value: unknown, now: Screen): boolean {
    const isOpen = now.get(id)?.[name].isOpen === true
    return isOpen && this.#isSaid(this.#under.get(`${id} ${name}`), textOf(name, value))
  }
  /** Whether that was typed there before a text that cannot be read. */
  #stoodReadable(id: string, name: Name, value: unknown, now: Screen): boolean {
    const isRefused = now.get(id)?.[name].isRefused === true
    return isRefused && this.#isSaid(this.#readable.get(`${id} ${name}`), textOf(name, value))
  }
  /**
   * The parcel goes with its plot when they have typed another one over it: that one is on the screen, is looked for in
   * the other plot, and is written after it (`#checkSaved` sees to that).
   */
  #isTypedOver(id: string, name: Name, changes: object, now: Screen): boolean {
    const { plot, plot_of: ground } = changes as Opened['values']
    if (name !== 'Parsel' || plot !== null || (ground ?? null) === null) return false
    const cell = (now.get(id) ?? this.#last.get(id))?.[name]
    return cell !== undefined && cell.text !== '' && !cell.isCarried
  }
  /**
   * What the plot has goes with it into a row that was on its way when they typed the plot. That one may have waited
   * for long to be opened: the row is in the list by then, and nobody has seen the value.
   */
  #isOfPlot(id: string, name: Name, changes: object): boolean {
    const { plot_of: plot, height } = changes as Opened['values']
    if (name !== 'Boy' || plot === undefined || this.#typed.has(`${id} Boy`)) return false
    return this.#givenIn(textOf('Bölge', plot)) === textOf('Boy', height)
  }
  /** It was typed and left there before what stands there now, which goes after it; and none that is older follows. */
  #isInTurn(
    id: string,
    name: Name,
    value: unknown,
    later: readonly { changes: object }[],
  ): boolean {
    const turns = this.#turns.get(`${id} ${name}`) ?? []
    const at = turns.indexOf(textOf(name, value))
    if (at === -1) return false
    turns.splice(0, at + 1)
    const waits = this.#woods.writes.seen().cellAt(id, { field: FIELDS[name] })
    const isWaiting = waits !== undefined && waits.text === turns.at(-1)
    return isWaiting || later.some(({ changes }) => Object.hasOwn(changes, FIELDS[name]))
  }
  #noteTurn(cell: string, text: string, isOwn: boolean, isUndone: boolean): void {
    const turns = this.#turns.get(cell) ?? []
    if (!isOwn) this.#turns.delete(cell)
    else if (turns.at(-1) !== text) this.#turns.set(cell, isUndone ? [text] : [...turns, text])
  }
  /** Before `#noteUnder`: what stood in the plot until its box was opened is still known then. */
  #noteHeight(row: string | null, now: Screen): void {
    const { cellAt } = this.#woods.writes.seen()
    const [was, is] = [this.#before.get(row ?? '')?.Boy, now.get(row ?? '')?.Boy]
    if (row !== null && is !== undefined) {
      const isUnnamed = this.#under.get(`${row} Bölge`)?.text === UNNAMED
      const isTyped = cellAt(row, { field: 'plot_of' })?.value === undefined
      const plot = labelIn('plot_of', this.#plots.get(row))
      if (is.text !== '') this.#heights.delete(row)
      else if (was?.isCarried === true && was.text !== '' && isUnnamed && isTyped)
        this.#heights.set(row, { text: was.text, plot })
    }
    for (const id of now.keys()) {
      const value = cellAt(id, { field: 'plot_of' })?.value
      if (typeof value === 'string') this.#plots.set(id, value)
    }
  }
  /** The plot they have typed is the one that was there: what came along with it is there again, and nothing else. */
  #isSamePlot(id: string, height: string, plot: string): boolean {
    const gone = this.#heights.get(id)
    return gone !== undefined && gone.text === height && gone.plot === plot
  }
  #noteUnder(now: Screen): void {
    const before = new Map(this.#under)
    this.#under.clear()
    for (const [id, cells] of now)
      for (const name of NAMES) {
        const { isOpen, isRefused } = cells[name]
        if (!isOpen && !isRefused) this.#readable.set(`${id} ${name}`, cells[name])
        if (!isOpen) continue
        const under = before.get(`${id} ${name}`) ?? this.#before.get(id)?.[name]
        if (under !== undefined) this.#under.set(`${id} ${name}`, under)
      }
  }
  /** `row`: in which something was done, if anything was. `isUndone`: that may be any that is saved. */
  #look(row: string | null = null, isUndone = false): void {
    if (this.#wrong.length > 0) this.#fail(this.#wrong.join(', '))
    const now = this.#screen()
    const done = row === null ? undefined : now.get(row)
    if (row !== null && done !== undefined) this.#meant.set(row, done)
    this.#noteHeight(row, now)
    this.#noteUnder(now)
    const { opened, sent } = this.#woods
    const laterOf = (id: string, at: number): typeof sent =>
      sent.slice(at + 1).filter(({ record }) => record === id)
    for (const [i, { id, requestId, values }] of opened.slice(this.#openings).entries()) {
      const body = bodyOf(id, values)
      const before = this.#requests.get(requestId)
      if (before !== undefined && before !== body) this.#fail('another body for the same request')
      this.#requests.set(requestId, body)
      if (before !== undefined) continue
      this.#checkSaid(id, values)
      // Asked for before the one that has opened it, it was refused, or never came there.
      const by = this.#woods.openedBy(id)
      const at = opened.findIndex((one) => one.id === id && one.requestId === by)
      if (at !== -1 && this.#openings + i > at) this.#fail(`${id} was opened twice`)
      this.#checkOpened(id, this.#hasDefaults ? { ...DEFAULTS, ...values } : values, now, values)
      if (!this.#begun.has(id) && !this.#accepted.has(id))
        this.#fail(`${id} was opened, and nobody has begun it`)
      if (this.#dropped.has(id)) this.#fail(`${id} was opened, and was thrown away`)
    }
    this.#openings = opened.length
    for (const [i, { record, changes, requestId }] of sent.slice(this.#changes).entries()) {
      // The same once more, as it had no answer: it is what stood there when it was sent first.
      const body = bodyOf(record, changes)
      const before = this.#requests.get(requestId)
      if (before !== undefined && before !== body) this.#fail('another body for the same request')
      this.#requests.set(requestId, body)
      if (before !== undefined) continue
      for (const [field, value] of Object.entries(changes)) {
        // `#take` looks at those.
        if (field === 'guards') continue
        const name = NAMES.find((one) => FIELDS[one] === field)
        const isTheirs =
          name !== undefined &&
          (this.#stood(record, name, value, now) ||
            this.#stoodUnder(record, name, value, now) ||
            this.#stoodReadable(record, name, value, now) ||
            this.#isTypedOver(record, name, changes, now) ||
            this.#isOfPlot(record, name, changes) ||
            this.#isInTurn(record, name, value, laterOf(record, this.#changes + i)))
        if (!isTheirs)
          this.#fail(`${field} of ${record} became ${JSON.stringify(value)}: that stood not there`)
      }
    }
    this.#changes = sent.length
    this.#checkMoves()
    // An undoing that waited for the connection is done by now.
    const isLate = this.#woods.undone.length > this.#undoings
    this.#undoings = this.#woods.undone.length
    if (!isUndone && !isLate) this.#checkOthers(row, now)
    for (const [id, cells] of now) {
      const typed = NAMES.filter((name) => {
        const { text, isCarried, isOpen, isRefused } = cells[name]
        const cell = `${id} ${name}`
        // Opened and nothing typed: what they had typed there before still stands in it.
        if (isOpen) return this.#typing === id || this.#typed.has(cell)
        const isOwn =
          !isCarried && text !== '' && text !== 'zorunlu' && !this.#isHeightOfPlot(name, text)
        if (isOwn) this.#typed.add(cell)
        else this.#typed.delete(cell)
        if (!isRefused) this.#noteTurn(cell, text, isOwn, isUndone || isLate)
        return isOwn
      })
      if (typed.length > 0 || this.#isPosted(id) || this.#accepted.has(id)) this.#begun.add(id)
      else this.#begun.delete(id)
    }
    for (const cell of this.#takenBack)
      if (!now.has(cell.split(' ')[0] ?? '')) this.#typed.delete(cell)
    this.#takenBack.clear()
    this.#before = now
    for (const [id, cells] of now) this.#last.set(id, cells)
  }
  /** Nothing is deleted that they have not said yes to. */
  #checkMoves(): void {
    const { moves } = this.#woods
    for (const move of moves.slice(this.#moves)) {
      const [id = '', is] = move.split(' ')
      this.counts[is === 'deleted' ? 'deleted' : 'back'] += 1
      if (is !== 'deleted') continue
      const at = this.#agreed.indexOf(id)
      if (at === -1) this.#fail(`${id} was deleted, and nobody has said so`)
      this.#agreed = this.#agreed.filter((_, i) => i !== at)
    }
    this.#moves = moves.length
  }
  /** Nothing is typed into it any more where it stood. */
  #isClosed(id: string): boolean {
    return !this.#screen().has(id) || this.#isDeleted(id)
  }
  #isDeleted(id: string): boolean {
    return this.#woods.moves.findLast((move) => move.startsWith(`${id} `)) === `${id} deleted`
  }
  /** Of what the server would write by itself: said by the person when they have typed it, and else not. */
  #checkSaid(id: string, values: Opened['values']): void {
    if (!this.#hasDefaults) return
    for (const name of ['Tür', 'Boy'] as const) {
      const cell = this.#meant.get(id)?.[name]
      if (cell === undefined || cell.isRefused || cell.isOpen) continue
      const isSaid = Object.hasOwn(values, FIELDS[name])
      const isOwn = !cell.isCarried && cell.text !== ''
      if (isOwn && !isSaid) this.#fail(`${id} was opened, and nothing says ${name} ${cell.text}`)
      if (name === 'Boy' && cell.isCarried && isSaid) this.#fail(`${id} said ${name} for them`)
    }
  }
  #checkOpened(id: string, values: Opened['values'], now: Screen, raw: Opened['values']): void {
    const plot = listOf('plot').find(
      (one) => one.id === (values['plot'] as { id?: string } | undefined)?.id,
    )
    const ground = (values['plot_of'] as { id?: string } | undefined)?.id
    const isTheirs = this.#meant.get(id)?.['Parsel'].isCarried !== true
    if (plot !== undefined && plot.of !== ground && !isTheirs)
      this.#fail(`${id} was opened with the parcel of another plot: ${JSON.stringify(values)}`)
    // A page that was left has shown it last.
    if (!this.#before.has(id) && !now.has(id)) return
    const meant = this.#meant.get(id)
    for (const name of NAMES) {
      if (this.#isGone(name)) {
        // With what they have typed there, or without it. With anything it is refused: what only comes along may have
        // done so and gone again before anybody has looked.
        const value = values[FIELDS[name]]
        const isTyped = this.#typed.has(`${id} ${name}`)
        // Refused with the row before, it is red, and it goes with the row once more as it stands there.
        const isRed = [this.#before, now, this.#last].some((screen) => {
          const cell = screen.get(id)?.[name]
          return cell?.isRefused === true && !cell.isApart && cell.text === textOf(name, value)
        })
        if (value !== undefined && isTyped && !isRed && !this.#stood(id, name, value, now))
          this.#fail(`${id} was opened with ${name} ${textOf(name, value)}`)
        continue
      }
      if (
        this.#hasDefaults &&
        !Object.hasOwn(raw, FIELDS[name]) &&
        (name === 'Boy' || name === 'Tür') &&
        meant?.[name].isRefused === true
      )
        continue
      const cell = meant?.[name]
      const sentText = textOf(name, values[FIELDS[name]])
      // A number that was taken is so no more once another part of it is; and it may be taken again right away.
      const isFree = cell?.isRefused === true && cell.text === sentText
      const isGiven = name === 'Boy' && cell?.text === '' && this.#isGivenUnseen(id, values)
      if (isGiven) continue
      if (!this.#stood(id, name, values[FIELDS[name]], now) && !(name === 'Ağaç no' && isFree))
        this.#fail(`${id} was opened with ${JSON.stringify(values)}: ${name} is another one`)
      if (cell === undefined || cell.text === UNNAMED) continue
      if (cell.isCarried && cell.isRefused) this.#fail(`${id} was opened with a wrong ${name}`)
      if (isFree) continue
      const said = cell.isRefused ? '' : cell.text
      const tall = this.#givenIn(textOf('Bölge', values['plot_of']))
      const isOwn = this.#typed.has(`${id} Boy`) || (!cell.isCarried && cell.text !== '')
      if (name === 'Boy' && this.#world === 'giving' && !isOwn) {
        // Where the plot has nothing it is what stood there, which was asked above.
        if (tall !== null && sentText !== tall)
          this.#fail(`${id} was opened with ${sentText}, and its plot says ${tall}`)
        if (tall !== null) this.counts.given += 1
        if (tall !== null && TALL[textOf('Bölge', values['plot_of'])] === undefined)
          this.counts.asked += 1
        continue
      }
      if (name === 'Boy' && tall !== null) this.counts.over += 1
      // Seen while it was looked up once more.
      if (said === '' && this.#blank.has(`${id} ${name}`)) continue
      const plot = textOf('Bölge', values['plot_of'])
      if (name === 'Boy' && said === '' && this.#isSamePlot(id, sentText, plot)) continue
      if (said !== sentText)
        this.#fail(
          `${id} was meant with ${name} ${said}, and opened with ${JSON.stringify(values)}`,
        )
    }
  }
  /** Nothing in a row becomes another value by itself, comes back or goes. */
  #checkOthers(row: string | null, now: Screen): void {
    for (const [id, was] of this.#before) {
      if (id === row) continue
      const is = now.get(id)
      if (is === undefined) {
        // Saved while the names were read again it is a row of the list, and no new one any more.
        if (this.#rollPlaces !== null) this.#noteSaved(id)
        if (this.#begun.has(id) && !this.#saved.has(id) && !this.#dropped.has(id))
          this.#fail(`${id} is gone`)
        continue
      }
      for (const name of NAMES) {
        const texts = [was[name].text, is[name].text]
        const isNothing = texts.every((text) => text === '' || text === 'zorunlu')
        // What only came along there goes without a word.
        if (this.#isGone(name) && !this.#typed.has(`${id} ${name}`)) continue
        const isByRule = this.#isByRule(name, texts) && !this.#typed.has(`${id} ${name}`)
        if (name === 'Boy' && this.#isGiven(id, is, texts)) continue
        if (name === 'Boy' && texts[0] === '' && this.#isSamePlot(id, is.Boy.text, is.Bölge.text))
          continue
        // Read again, the table looks up once more what only came along: nothing stands there until it is known.
        const isLookedUp = was[name].isCarried && is[name].text === ''
        if (this.#rollPlaces !== null && isLookedUp) this.#blank.add(`${id} ${name}`)
        if (texts.includes('') && this.#blank.has(`${id} ${name}`)) continue
        if (!isNothing && !isByRule && texts[0] !== texts[1] && !texts.includes(UNNAMED))
          this.#fail(`${name} of ${id} was ${was[name].text} and is ${is[name].text}`)
      }
    }
  }

  #givenIn(plot: string): string | null {
    const one = listOf('plot_of').find(({ label }) => label === plot)
    const tall = this.#world === 'giving' ? tallIn(one) : undefined
    return tall === undefined ? null : String(tall)
  }
  /** A height that only a plot says: once the row is on its way or saved, nothing in it tells that nobody typed it. */
  #isHeightOfPlot(name: Name, text: string): boolean {
    return this.#world === 'giving' && name === 'Boy' && Number(text) > MOST_TYPED
  }
  /** Nobody has typed there, and nobody knew it, or it is by now what the plot of the row says. */
  #isGiven(id: string, row: Row, [was, is]: readonly string[]): boolean {
    if (this.#world !== 'giving' || this.#typed.has(`${id} Boy`)) return false
    return was === '' || is === this.#givenIn(row['Bölge'].text)
  }
  /** The plot is looked up once more, and nobody has typed there: until it is known what it says nothing stands there. */
  #isAwaited(id: string, [, is]: readonly string[]): boolean {
    const plot = this.#woods.writes.seen().cellAt(id, { field: 'plot_of' })
    const isLookedUp = plot?.state === 'draft' && plot.value === undefined
    return this.#world === 'giving' && is === '' && isLookedUp && !this.#typed.has(`${id} Boy`)
  }
  /** The rule has written over the default, and the answer says so. */
  #isByRule(name: Name, texts: readonly string[]): boolean {
    const isRuled = texts.join() === [DEFAULTS.height, RULED].join()
    return this.#hasDefaults && name === 'Boy' && isRuled
  }

  /** The new row they are in. */
  #own(): string | null {
    const row = document.activeElement?.closest('.grid-row.is-new')
    if (row == null) return null
    return [...this.#screen().keys()][all('.grid-row.is-new').indexOf(row as HTMLElement)] ?? null
  }
  #ownColumn(): Name | undefined {
    const cell = document.activeElement?.closest('[role="gridcell"]')
    return NAMES.find((name) => String(placeOf(name)) === cell?.getAttribute('data-column'))
  }
  async #do(what: string, work: () => void, row: string | null = this.#own()): Promise<void> {
    this.#note(`${what} (${row ?? 'no new row'})`)
    const typing = box()
    work()
    if (box() !== typing && typing !== null) this.#typing = null
    this.#look(row)
    await settle()
    this.#look()
  }

  #valueFor(name: Name): string {
    this.#serial += 1
    switch (name) {
      case 'Ağaç no':
        return this.#roll(8) === 0
          ? 'W1'
          : this.#roll(8) === 0
            ? `W${String(this.#serial)}R1`
            : `W${String(this.#serial)}`
      case 'Tür':
        return ['Meşe', 'Çam', 'Kaya'][this.#roll(9)] ?? 'Çam'
      case 'Boy':
        return this.#roll(8) === 0 ? 'uzun' : String(1 + (this.#serial % MOST_TYPED))
      case 'Bölge':
        return ['B-1', 'B-2', 'B-9'][this.#roll(7) % 3] ?? 'B-1'
      case 'Parsel':
        return ['P-1', 'P-2', 'P-3'][this.#roll(3)] ?? 'P-1'
    }
  }
  /** Into the cell they are in. */
  async #type(): Promise<void> {
    const [row, name] = [this.#own(), this.#ownColumn()]
    if (row === null || name === undefined) return
    if (this.#woods.under().some(({ id, isNew }) => id === row && isNew === 'deleted')) {
      await this.#do('a letter in a deleted row', () => {
        press('9')
      })
      if (box() !== null) this.#fail('a deleted row has opened')
      return
    }
    const text = this.#valueFor(name)
    await this.#do(`${name} ${text}`, () => {
      if (box() === null) press(text.slice(0, 1))
      if (box() === null) this.#fail('the cell did not open')
      // Letter by letter: also where the same stands there already.
      typeInto(`${text.slice(0, 1)} `)
      typeInto(text)
      this.#typing = row
    })
    if (this.#own() !== row) this.#fail('in another row after typing')
    if (this.#roll(4) === 0) await this.#happens()
    // The text is among what was not saved.
    if (this.#own() !== row && this.#isClosed(row)) {
      const { problems } = this.#woods.writes.seen()
      if (!problems.some(({ cells }) => cells.some((one) => one.text === text)))
        this.#fail(`${text} is lost`)
      return
    }
    if (this.#own() !== row || box()?.value !== text)
      this.#fail(`${text} is in the box no more: ${String(box()?.value)}`)
    const key = ['Enter', 'Tab', 'Tab', 'Tab', 'ArrowUp', 'press'][this.#roll(6)] ?? 'Enter'
    if (key === 'press') await this.#go()
    // In a list it goes to the option above.
    else if (key === 'ArrowUp' && name !== 'Boy' && name !== 'Ağaç no') await this.#key('Tab')
    else await this.#key(key)
    const cell = this.#screen().get(row)?.[name]
    if (cell !== undefined && cell.text !== text) this.#fail(`${text} is not in its cell`)
  }
  async #key(key: string): Promise<void> {
    const [row, name] = [this.#own(), this.#ownColumn()]
    const isNumber = name === 'Ağaç no' && box() !== null && box()?.value !== ''
    if (key === 'Enter' && row !== null && isNumber) this.#accepted.add(row)
    const { cellAt } = this.#woods.writes.seen()
    const isAskedAt = ({ row: of, slot, text }: Guard): boolean =>
      of === row && cellAt(of, { field: 'guards', slot })?.text === text
    const asked = key === 'Escape' ? this.#lastGuards().filter(isAskedAt) : []
    await this.#do(key, () => {
      press(key)
      // On a cell that is asked about it lets go of what was typed there.
      const now = this.#woods.writes.seen()
      this.#leave(
        asked.filter(
          ({ row: of, slot, isTaken }) =>
            !isTaken && now.cellAt(of, { field: 'guards', slot }) === undefined,
        ),
      )
    })
  }
  /** Enter on the number of the last row, and once more on those after it. */
  async #onward(): Promise<void> {
    const cell = all('.grid-row.is-new')
      .at(-1)
      ?.querySelector(`[data-column="${String(placeOf('Ağaç no'))}"]`)
    if (cell == null) return
    await this.#do('a press on the last number', () => {
      this.#press(cell)
    })
    for (let n = 2 + this.#roll(3); n > 0; n -= 1) await this.#key('Enter')
  }
  /** Another plot in a row that is on its way. */
  async #underWay(): Promise<void> {
    const known = this.#woods.writes.seen().newRows
    const sent = known.find(({ openedAt, isSent }) => openedAt === null && isSent)
    const at = sent === undefined ? -1 : [...this.#screen().keys()].indexOf(sent.record)
    const cell = all('.grid-row.is-new')[at]?.querySelector(
      `[data-column="${String(placeOf('Bölge'))}"]`,
    )
    if (cell == null) return
    await this.#do(`a press on Bölge of ${String(sent?.record)}`, () => {
      this.#press(cell)
    })
    await this.#type()
  }
  async #add(): Promise<void> {
    const button = all('button').find((one) => one.textContent === 'Yeni Ağaç')
    const before = new Set(this.#screen().keys())
    await this.#do('the button', () => {
      if (button !== undefined) click(button)
      if (this.#isFiltered) this.#checkLed(before)
    })
    if (this.#own() === null || box() === null) this.#fail('the button led to no new row')
  }
  /** What the button has brought along; `before`: the rows that were there. */
  #checkLed(before: ReadonlySet<string>): void {
    const screen = this.#screen()
    const id = this.#own()
    const now = id === null || before.has(id) ? undefined : screen.get(id)
    if (now === undefined) return
    if (!['B-1', UNNAMED].includes(now['Bölge'].text)) this.#fail('it is a row of another plot')
    const [last, row] =
      [...screen].findLast(([one]) => before.has(one) && !this.#isDeleted(one)) ?? []
    const plot = row?.['Bölge']
    const waits = this.#woods.writes.seen().cellAt(last ?? '', { field: 'plot_of' })
    // Nobody can say which plot that is.
    const isUnknown =
      waits !== undefined && waits.value === undefined && waits.look?.parts[0]?.id === undefined
    if (plot?.text === UNNAMED || plot?.isRefused === true || isUnknown) return
    const isSame = plot?.text === 'B-1'
    const came = isSame ? (row?.Parsel.text ?? '') : ''
    if (now.Parsel.text !== came)
      this.#fail(`${String(id)} begins with the parcel "${now.Parsel.text}", and not "${came}"`)
    if (came !== '') this.counts.led += 1
    const tall = isSame ? (row?.Boy.text ?? '') : ''
    if (this.#world === 'plain' && now.Boy.text !== tall)
      this.#fail(`${String(id)} begins with ${now.Boy.text}, and not ${tall}`)
  }
  /** Presses a cell of a new row, or of the list. */
  async #go(): Promise<void> {
    const rows = all('.grid-row.is-new')
    const at = this.#roll(rows.length + 1)
    const row = rows[at]
    const name = NAMES[this.#roll(NAMES.length)] ?? 'Boy'
    if (row === undefined) {
      const cell = this.#listed()
      await this.#do('a press on the list', () => {
        this.#press(cell)
      })
      return
    }
    const id = [...this.#screen().keys()][at] ?? null
    const cell = row.querySelector(`[data-column="${String(placeOf(name))}"]`)
    if (cell === null) return
    await this.#do(`a press on ${name} of ${String(id)}`, () => {
      this.#press(cell)
    })
    // A row nobody has begun goes when they are elsewhere.
    if (this.#own() !== id) this.#fail(`the press led to ${String(this.#own())}`)
  }
  /** A cell of the list. */
  #listed(): Element {
    const rows = all('.grid-body > [data-row]:not(.is-new):not(.is-coming)')
    const row = rows[this.#roll(rows.length)]
    const cell = row?.querySelector(`[data-column="${String(placeOf('Boy'))}"]`)
    return cell ?? this.#fail('there is no list')
  }
  #press(cell: Element): void {
    hand('pointerdown', cell)
    act(() => {
      if (box() !== null && !cell.contains(box())) query('[role="grid"]').focus()
    })
    hand('pointerup', cell)
    hand('click', cell)
  }
  async #discard(): Promise<void> {
    const button = all('button').find((one) => one.textContent === 'Satırdan vazgeç')
    const row = this.#own()
    if (button === undefined || row === null) return
    this.#dropped.add(row)
    await this.#do('the row is thrown away', () => {
      click(button)
    })
    if (this.#screen().has(row)) this.#fail('it is still there')
    if (this.#own() !== null) this.#fail('in a row nobody has chosen')
  }

  /** "Undo" or "Redo" (decision 0029, section 3): of a row that is not saved nothing goes back, and nobody is moved. */
  async #undo(only?: 'y'): Promise<void> {
    if (box() !== null && this.#typing !== null) return
    const key = only ?? (this.#rollUndo(4) === 0 ? 'y' : 'z')
    const [own, before, agreed] = [this.#own(), this.#screen(), this.#agreed.length]
    const unsaved = this.#woods.writes
      .seen()
      .newRows.filter(({ openedAt }) => openedAt === null)
      .map(({ record }) => record)
    const apart = this.#apart()
    this.#note(key === 'z' ? 'Geri al' : 'Yinele')
    this.counts.undone += 1
    press(key, { ctrlKey: true })
    this.#answerQuestion()
    const isDeleting = this.#agreed.length > agreed
    if (this.#own() !== own) this.#fail('an undoing has moved them')
    const now = this.#screen()
    for (const id of unsaved)
      for (const name of NAMES) {
        const texts = [before.get(id)?.[name].text ?? '', now.get(id)?.[name].text ?? '']
        const isNothing = texts.every((text) => text === '' || text === 'zorunlu')
        if (!isNothing && texts[0] !== texts[1])
          this.#fail(`undone in a row that is not saved: ${name} of ${id}, ${texts.join(' > ')}`)
      }
    this.#look(null, true)
    await settle()
    this.#look(null, true)
    this.#noteApart(apart, key)
    // Else it would seldom come back: whatever is typed next takes that away.
    if (isDeleting && this.#rollUndo(2) === 0) await this.#undo('y')
  }

  /** The cells that are listed by themselves, as their columns are gone. */
  #apart(): ReadonlySet<string> {
    const { problems } = this.#woods.writes.seen()
    return new Set(
      problems.flatMap(({ record, cells }) =>
        cells.flatMap(({ spot, isApart }) => {
          const name = NAMES.find((one) => FIELDS[one] === spot.field)
          return isApart === true && name !== undefined ? [`${record} ${name}`] : []
        }),
      ),
    )
  }
  /** One press takes one of them back (decision 0024, section 5), or lists it again; also of a row that is in the list. */
  #noteApart(before: ReadonlySet<string>, key: 'y' | 'z'): void {
    const now = this.#apart()
    const gone = [...before].filter((cell) => !now.has(cell))
    if (gone.length > (key === 'z' ? 1 : 0)) this.#fail(`one press has taken ${gone.join()} back`)
    for (const cell of gone) this.#typed.delete(cell)
    for (const cell of now) this.#typed.add(cell)
  }

  /** It comes with the press or not at all, and a letter does not answer it. */
  #answerQuestion(): void {
    const dialog = document.querySelector('dialog[open]')
    if (dialog === null) return
    const { writes, moves, undone } = this.#woods
    const id = writes.seen().undoIn(VIEW.id).question?.record ?? ''
    const before = [moves.length, undone.length]
    press('W')
    if (this.#rollUndo(3) === 0) press('z', { ctrlKey: true })
    if ([moves.length, undone.length].join() !== before.join())
      this.#fail(`${id} was asked to be deleted while they were asked`)
    const isYes = this.#rollUndo(3) !== 0
    this.#note(`${isYes ? 'yes' : 'no'}: ${id} is to be deleted`)
    if (isYes) this.#agreed = [...this.#agreed, id]
    const name = isYes ? 'Kaydı sil' : 'Vazgeç'
    const button = [...dialog.querySelectorAll('button')].find((one) => one.textContent === name)
    if (button === undefined) this.#fail(`no ${name}`)
    if (isYes) {
      click(button)
      if (document.querySelector('dialog[open]') === null)
        this.#fail('answered by a press too soon')
      passHold()
    }
    click(button)
    if (document.querySelector('dialog[open]') !== null) this.#fail('they are asked once more')
  }

  async #answer(): Promise<void> {
    for (const done of this.#held.splice(0)) done()
    await settle()
  }
  async #happens(): Promise<void> {
    const row = this.#own()
    const before = this.#woods.moves.length
    const wasOpen = box() !== null
    const what = this.#roll(7)
    if (what < 2) {
      this.#note('answers')
      await this.#answer()
    } else if (what === 2) {
      this.#isSlow = !this.#isSlow
      this.#note(this.#isSlow ? 'slow' : 'fast')
      if (!this.#isSlow) await this.#answer()
    } else if (what === 3) {
      this.#total = 5 + this.#roll(60)
      const by = this.#roll(9)
      this.#note(`another list of ${String(this.#total)}`)
      await this.#woods.list(this.#total, (n) => n + by)
      for (const id of this.#woods.opened.map((one) => one.id)) this.#noteSaved(id)
    } else if (what === 4) {
      this.#note('back to the tab')
      await this.#woods.renew()
    } else if (what === 5) {
      this.#note('no connection')
      this.#woods.answer = { code: 'network_error' }
      await settle()
    } else {
      this.#note('time goes by')
      this.#woods.answer = null
      await act(() => this.#woods.clock.pass(20_000))
    }
    await settle()
    this.#look()
    // A record has gone to its place in the list, or was deleted as they had said, and they are in no cell. That it
    // is back by now, as they had said too, does not open the box again that was closed with it.
    const wasDeleted = wasOpen && this.#woods.moves.slice(before).includes(`${row ?? ''} deleted`)
    const isGone = row !== null && this.#own() === null && (this.#isClosed(row) || wasDeleted)
    if (row !== null && this.#own() !== row && !isGone) this.#fail('in another row by itself')
  }
  /**
   * The table was away for a moment, to be read again: what the plot gives may have come meanwhile, and the row may have
   * gone with it before anybody has looked. Nothing but that.
   */
  #isGivenUnseen(id: string, values: Opened['values']): boolean {
    if (this.#rollPlaces === null || this.#typed.has(`${id} Boy`)) return false
    const tall = this.#givenIn(textOf('Bölge', values['plot_of']))
    return tall !== null && textOf('Boy', values['height']) === tall
  }
  /** What the server has by now. */
  #noteSaved(id: string): void {
    const { rowAtServer, numberOf, opened, openedBy } = this.#woods
    if (Number.isNaN(numberOf(id)) || this.#saved.has(id)) return
    const by = openedBy(id)
    const values = opened.find((one) => one.id === id && one.requestId === by)?.values
    if (values !== undefined && rowAtServer(numberOf(id)).id === id) this.#saved.set(id, values)
  }
  async #load(): Promise<void> {
    if (box() !== null) await this.#key('Tab')
    this.#note('the page is loaded again')
    this.counts.loaded += 1
    for (const { id } of this.#woods.opened) this.#noteSaved(id)
    const before = new Map([...this.#screen()].filter(([id]) => this.#isWaiting(id)))
    window.dispatchEvent(new Event('pagehide'))
    this.#woods.stores.stop()
    this.#held = []
    this.#tab.locks.releaseAll()
    this.#isSlow = false
    await this.open()
    for (const [id, row] of before) {
      const now = this.#before.get(id)
      const isSent = this.#woods.opened.some((one) => one.id === id)
      if (now === undefined && !isSent) this.#fail(`${id} was not there after the page was loaded`)
      for (const name of NAMES)
        if (now !== undefined && !row[name].isCarried && row[name].text !== now[name].text)
          if (
            ![row[name].text, now[name].text].some((one) => ['', 'zorunlu', UNNAMED].includes(one))
          )
            this.#fail(`${name} was ${row[name].text} and is ${now[name].text} on the new page`)
    }
    this.#look()
  }
  #isWaiting(id: string): boolean {
    const one = this.#woods.writes.seen().newRows.find(({ record }) => record === id)
    return one?.openedAt === null && one.isBegun && !this.#dropped.has(id)
  }

  /** One of the questions under the table: opened, taken for another, or left; and whatever happens meanwhile. */
  async #openOne(): Promise<void> {
    const [question, ...more] = this.#woods.writes.missing()
    const ask = all('button').find((one) => /^Yeni (Bölge|Parsel) aç$/.test(one.textContent))
    if (question === undefined || ask === undefined || more.length > 0) return
    // The box their last Enter has opened, with nothing typed in it.
    if (box() !== null) await this.#key('Escape')
    if (this.#woods.writes.missing()[0]?.key !== question.key) return
    const { number, ground, rows } = question
    const name: Name = question.column.path === 'plot' ? 'Parsel' : 'Bölge'
    const own = this.#own()
    const field = FIELDS[name]
    const others = listOf(field).filter(({ of }) => of === ground?.id)
    const other = others[this.#rollOpen(others.length)]
    const isOffered = this.#rollOpen(2) === 0 && other !== undefined
    const { server } = this.#made
    server.answerNear = () =>
      Promise.resolve({
        ok: true,
        data: isOffered
          ? { ...NOTHING_NEAR, same: [{ id: other.id, label: other.label }] }
          : NOTHING_NEAR,
      })
    this.#note(`the window of ${name} ${number}, for ${String(rows)}`)
    const opened = server.created.length
    click(ask)
    const window_ = document.querySelector<HTMLElement>('dialog.form-dialog[open]')
    if (window_ === null) this.#fail('no window')
    this.#look()
    await settle()
    const inside = (label: string): HTMLElement =>
      [...window_.querySelectorAll('button')].find((one) => one.textContent === label) ??
      this.#fail(`no ${label} in the window`)
    const [box_, tall] = window_.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      'input, select',
    )
    if (box_ === undefined) this.#fail('no field in the window')
    fillIn(box_, box_ instanceof HTMLSelectElement ? 'o1' : '1')
    // What the plot gives to its trees; it may be left empty.
    const isTall = this.#world === 'giving' && name === 'Bölge' && this.#rollOpen(3) > 0
    if (isTall && tall !== undefined) fillIn(tall, String(600 + this.#rollOpen(99)))
    if (this.#rollOpen(3) === 0) await this.#happens()
    const what = this.#rollOpen(6)
    const before = this.#screen()
    if (isOffered && what < 3) {
      this.#note(`${other.label} is meant`)
      this.counts.chosen += 1
      this.#mean(name, number, other.label, ground?.name)
      click(inside('Var olanı kullan'))
    } else if (what === 3) {
      this.#note('left again')
      click(inside('Vazgeç'))
      click(inside('Kaydetmeden kapat'))
    } else {
      if (what === 4) {
        this.#note('somebody else is faster')
        const id = `theirs ${String(server.created.length)}`
        const on = ground === null ? {} : { on: ground.id }
        const values = isTall ? { values: { tall: 599 } } : {}
        server.byOther(name === 'Bölge' ? 'plot' : 'parcel', { id, number, ...on, ...values })
      }
      this.#note('opened')
      this.counts.linked += 1
      this.#mean(name, number, number, ground?.name)
      const isLost = what === 5
      server.afterNew = (answer) => Promise.resolve(isLost ? failure('network_error') : answer)
      const send = inside(isOffered ? 'Yine de yeni aç' : 'Aç')
      click(send)
      await settle()
      if (isLost) {
        server.afterNew = (answer) => Promise.resolve(answer)
        if (this.#rollOpen(2) === 0) click(send)
        else {
          this.#note('left, and nobody knows whether it was opened')
          click(inside('Vazgeç'))
          click(inside('Kapat'))
        }
      }
    }
    await settle()
    if (document.querySelector('dialog[open]') !== null) this.#fail('the window is still there')
    this.#look(null, true)
    if (what !== 3) this.#checkLinked(before, name, question.key)
    if (this.#own() !== own && this.#screen().has(own ?? ''))
      this.#fail('the window has moved them')
    if (new Set(server.created.map(({ id }) => id)).size > opened + 1)
      this.#fail('opened more than once')
    const same = listOf(field).filter((one) => one.label === number && one.of === ground?.id)
    if (same.length > 1) this.#fail(`${number} is there ${String(same.length)} times`)
  }
  /** Nobody waits for it any more; and where the number came along, all that came with it stands there still. */
  #checkLinked(before: Screen, name: Name, key: string): void {
    const { writes, answer } = this.#woods
    const isWaiting = writes.missing().some((one) => one.key === key)
    if (isWaiting && !this.#isSlow && answer === null) this.#fail('it is asked about once more')
    const now = this.#screen()
    for (const [id, was] of before) {
      const is = now.get(id)
      if (is === undefined || !was[name].isRefused || !was[name].isCarried) continue
      for (const other of ['Tür', 'Boy'] as const) {
        const texts = [was[other].text, is[other].text]
        if (this.#isGone(other) && was[other].isCarried) continue
        // Linked it may have been saved as well, and the rule has written over what nobody had typed.
        const isByRule = was[other].isCarried && this.#isByRule(other, texts)
        if (other === 'Boy' && (this.#isGiven(id, is, texts) || this.#isAwaited(id, texts)))
          continue
        if (texts[0] !== '' && texts[0] !== texts[1] && !isByRule)
          this.#fail(`${other} of ${id} was ${was[other].text} and has gone with the number`)
      }
    }
  }
  /**
   * What the number stands for from now on, wherever it waits beside the same plot: also in a row that is in the list by
   * now, and where the server is still asked for it.
   */
  #mean(name: Name, number: string, label: string, ground: string | undefined): void {
    const { cellAt } = this.#woods.writes.seen()
    for (const [id, row] of new Map([...this.#last, ...this.#screen()])) {
      const cell = cellAt(id, { field: FIELDS[name] })
      const isWaiting = cell !== undefined && cell.value === undefined && cell.text === number
      const isBeside = ground === undefined || row['Bölge'].text === ground
      if (!isWaiting || !isBeside) continue
      const now = { ...row, [name]: { ...row[name], text: label, isRefused: false } }
      if (this.#meant.has(id)) this.#meant.set(id, now)
      this.#last.set(id, now)
    }
  }

  async step(): Promise<void> {
    for (const { id } of this.#woods.opened) this.#noteSaved(id)
    // What is undone is no more what was typed: with places that is asked in write-store-random.test.ts.
    if (this.#rollPlaces !== null) await this.#inPlaces()
    else if (this.#rollUndo(8) === 0 && this.#own() !== null) await this.#undo()
    if (this.#rollGone?.(20) === 0 && this.#gone.size < 2) this.#takeAway()
    if (this.#rollOpen(2) === 0) await this.#openOne()
    const what = this.#roll(30)
    if (this.#own() === null || what === 0) await this.#add()
    else if (what < 12) await this.#type()
    else if (what < 14) await this.#key(['Enter', 'Enter', 'Tab', 'Escape'][this.#roll(4)] ?? '')
    else if (what < 17) await this.#go()
    else if (what === 17) await this.#discard()
    else if (what === 18 && this.#roll(3) === 0) await this.#load()
    else if (what === 19 || what === 20) await this.#onward()
    else if (what > 20 && what < 24) await this.#underWay()
    else await this.#happens()
  }

  /** What stands in a row by now is what the server has; what is not saved is said not to be. */
  #checkSaved(): void {
    const { writes, rowAtServer, numberOf } = this.#woods
    for (const [at, [id, row]] of [...this.#screen()].entries()) {
      if (!this.#saved.has(id)) continue
      const isPale = [...all('.grid-row.is-new')][at]?.classList.contains('is-deleted')
      if (isPale !== this.#isDeleted(id)) this.#fail(`${id} looks deleted: ${String(isPale)}`)
      if (isPale) continue
      const { values } = rowAtServer(numberOf(id))
      for (const name of NAMES) {
        const waits = writes.seen().cellAt(id, { field: FIELDS[name] })
        // What goes with another plot goes when that one is known: it is blank until then, and the plot is said to
        // be wrong.
        const isWithPlot = waits?.state === 'draft' && row['Bölge'].isRefused
        if (isWithPlot || (waits !== undefined && waits.state !== 'draft')) continue
        const value = values[FIELDS[name]] as { items?: { label: string }[] } | null | undefined
        const isLink = name === 'Bölge' || name === 'Parsel'
        const saved = isLink ? (value?.items?.[0]?.label ?? '') : textOf(name, value)
        if (row[name].text !== saved)
          this.#fail(`${name} of ${id} is ${row[name].text}, and ${saved} at the server`)
      }
    }
  }

  /**
   * Every row that is not saved is counted under the table once: with the number it waits for, or, where anything else
   * is wrong in it, among those that are not saved.
   */
  #checkCounted(stuck: ReadonlySet<string>): void {
    const label = all('.write-problems, .write-asks')
      .map((one) => one.textContent)
      .join(' | ')
    const screen = this.#screen()
    const cellsOf = (id: string): readonly Shown[] =>
      Object.values(screen.get(id) ?? this.#fail(`${id} is not saved, and is not on the screen`))
    const isWaiting = (id: string): boolean => cellsOf(id).some(({ isAsked }) => isAsked)
    const isWrong = (id: string): boolean =>
      cellsOf(id).some(({ isRefused, isAsked }) => isRefused && !isAsked)
    const wrong = [...stuck].filter((id) => isWrong(id) || !isWaiting(id))
    const said = Number(/(\d+) satır(?: ve \d+ hücre)? kaydedilmedi/.exec(label)?.[1] ?? 0)
    if (said !== wrong.length)
      this.#fail(`${String(wrong.length)} rows are not saved, and it says ${label}`)
    const waiting = [...stuck].filter(isWaiting)
    const missing = this.#woods.writes.missing()
    const asked = new Set(missing.flatMap((one) => one.waiting.map(({ record }) => record)))
    for (const id of waiting) if (!asked.has(id)) this.#fail(`nobody asks what ${id} waits for`)
    // Of one number so many rows are said; a row of the list may wait for it as well.
    const rows = Number(/(\d+) satır onu bekliyor/.exec(label)?.[1] ?? 0)
    if (missing.length === 1 ? rows !== asked.size : rows !== 0)
      this.#fail(`${String(asked.size)} rows wait, and it says ${label}`)
    if (missing.length > 1 && !label.includes(`${String(missing.length)} numara bulunamadı`))
      this.#fail(`${String(missing.length)} numbers are not there, and it says ${label}`)
  }

  async finish(): Promise<void> {
    this.#note('the end')
    this.#isSlow = false
    this.#woods.answer = null
    if (this.#rollPlaces !== null) {
      await this.#answer()
      await this.#readNames()
    }
    if (box() !== null) press('Tab')
    press('Escape')
    this.#look(this.#own())
    await this.#answer()
    await this.#do('a press on the list', () => {
      this.#press(this.#listed())
    })
    await act(() => this.#woods.clock.pass(120_000))
    await this.#answer()
    this.#look()
    const isAsked = (): boolean =>
      this.#woods.writes
        .seen()
        .problems.some(({ cells }) =>
          cells.some(({ trouble }) => trouble?.code === 'place_renamed'),
        )
    for (let i = 0; i < 30 && isAsked(); i += 1) {
      await this.#answerPlaces(true)
      await act(() => this.#woods.clock.pass(60_000))
      await this.#answer()
      this.#look()
    }
    if (isAsked()) this.#fail('a place is asked about for ever')
    this.#checkGuards()
    for (const { id } of this.#woods.opened) this.#noteSaved(id)
    this.#checkSaved()
    const { newRows, stuckRows } = this.#woods.writes.seen()
    for (const id of this.#begun) {
      if (this.#dropped.has(id) || this.#saved.has(id)) continue
      if (!newRows.some(({ record }) => record === id)) this.#fail(`${id} is nowhere`)
      if (!stuckRows.has(id)) this.#fail(`${id} is not saved, and nothing says so`)
      if (isHeldByGone(this.#woods.writes.seen(), id, (field) => this.#gone.has(field)))
        this.#fail(`${id} is not saved, and only a column that is gone is wrong in it`)
    }
    this.#checkCounted(stuckRows)
    this.#checkApart()
    this.counts.saved = this.#saved.size
  }
}

/** Of a longer run: `SEEDS=200`, or `SEEDS=101-200`; `SEEDS=46-46` is that one alone. */
const [LAST = 16, FIRST = 1] = (process.env['SEEDS'] ?? '16').split('-').map(Number).toReversed()
const SEEDS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i)
const STEPS = 45

async function run(
  seed: number,
  world: World = seed % 2 === 0 ? 'defaults' : 'plain',
  isFiltered = false,
  isLosing = false,
  hasPlaces = false,
): Promise<Planter> {
  const planter = new Planter(
    ...([dice(seed), dice(seed + 500), dice(seed + 900), world, isFiltered] as const),
    isLosing ? dice(seed + 1_300) : null,
    hasPlaces ? dice(seed + 1_700) : null,
  )
  await planter.open()
  for (let i = 0; i < STEPS; i += 1) await planter.step()
  await planter.finish()
  return planter
}

describe('a new row is saved as it stood on the screen, once, or it is still there', () => {
  const total = { saved: 0, refused: 0, loaded: 0, deleted: 0, back: 0, linked: 0, chosen: 0 }
  it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
    const planter = await run(seed)
    for (const name of Object.keys(total) as (keyof typeof total)[])
      total[name] += planter.counts[name]
  })
  // A few of them alone need not come across everything.
  it.skipIf(SEEDS.length < 16)('and all of that has happened', () => {
    if (total.saved < SEEDS.length || Object.values(total).includes(0))
      throw new Error(JSON.stringify(total))
  })
})

describe('the same where the plot says how high its trees are', () => {
  const total = { saved: 0, given: 0, asked: 0, over: 0, loaded: 0, linked: 0 }
  it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
    const { counts } = await run(seed, 'giving')
    for (const name of Object.keys(total) as (keyof typeof total)[]) total[name] += counts[name]
  })
  it.skipIf(SEEDS.length < 16)('and all of that has happened', () => {
    if (Object.values(total).includes(0)) throw new Error(JSON.stringify(total))
  })
})

describe.each(['giving', 'plain'] as const)(
  'the same in a table filtered by a plot (%s)',
  (world) => {
    const total = { saved: 0, led: 0, loaded: 0 }
    it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
      const { counts } = await run(seed, world, true)
      for (const name of Object.keys(total) as (keyof typeof total)[]) total[name] += counts[name]
    })
    it.skipIf(SEEDS.length < 16)('and all of that has happened', () => {
      if (Object.values(total).includes(0)) throw new Error(JSON.stringify(total))
    })
  },
)

describe.each(['plain', 'giving'] as const)(
  'the same while columns are taken away (%s)',
  (world) => {
    const total = { saved: 0, apart: 0, loaded: 0 }
    it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
      const { counts } = await run(seed, world, false, true)
      for (const name of Object.keys(total) as (keyof typeof total)[]) total[name] += counts[name]
    })
    it.skipIf(SEEDS.length < 16)('and all of that has happened', () => {
      if (Object.values(total).includes(0)) throw new Error(JSON.stringify(total))
    })
  },
)

describe('the same with places of guards that are given other names', () => {
  const total = {
    ...{ saved: 0, guards: 0, renamed: 0, refusedPlaces: 0, agreed: 0, left: 0, lost: 0 },
  }
  it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
    const { counts } = await run(seed, seed % 2 === 0 ? 'giving' : 'plain', false, false, true)
    for (const name of Object.keys(total) as (keyof typeof total)[]) total[name] += counts[name]
  })
  it.skipIf(SEEDS.length < 16)('and all of that has happened', () => {
    if (Object.values(total).includes(0)) throw new Error(JSON.stringify(total))
  })
})

// Runs that have come across something, each with what it was. What a run does hangs on every step of it: the same is
// asked step by step in open-record.test.tsx and undo.test.tsx.
it.each<readonly [number, string]>([
  [220, 'the row they are typing into is deleted, as they had said without a connection'],
  [232, 'the same, and its text is among what was not saved'],
  [254, 'a parcel was typed, and the plot of its row is another one since'],
  [255, 'the plot of a saved row is not saved yet, and the next row begins with it'],
  [266, 'a number that is taken is asked for once more, and taken again'],
  [374, 'a row is linked and saved, and the rule writes over its default'],
  [81005, 'a row is deleted and is back at once, as they had said both without a connection'],
])('found once (%i): %s', async (seed) => {
  await run(seed)
})
it.each<readonly [number, World, string]>([
  [
    171,
    'plain',
    'a row is refused for a column that is gone, and goes once more with what stands there in red',
  ],
  [171, 'giving', 'the same where the plot says how high its trees are'],
  [
    225,
    'giving',
    'a value is undone without a connection, and its row is in the list before that is done',
  ],
  [277, 'giving', 'the plot before is chosen in the window, and what came along with it is back'],
])('found once while columns are taken away (%i, %s): %s', async (seed, world) => {
  await run(seed, world, false, true)
})
