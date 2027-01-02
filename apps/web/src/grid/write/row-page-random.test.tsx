import { act } from 'react'
import { afterEach, beforeEach, describe, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { setupGrid } from '../test-support.tsx'
import type { GridView } from '../types.ts'
import { LISTS, PLANTING, type Option } from './test-groups.tsx'
import { isHeldByGone } from './test-gone.ts'
import {
  openingServer,
  openingView,
  PLOT_OPENS_GIVING,
  type OpeningTable,
} from './test-opening.tsx'
import {
  add,
  BACK,
  BACK_WAYS,
  clockOfPage,
  field,
  numberCell,
  onPage,
  openField,
  openPhone,
  page,
  question,
  says,
  sheet,
  tap,
  tapTwice,
  touch,
  window_,
} from './test-page.ts'
import { box, noTrees, settle, typeInto, type Opened } from './test-table.tsx'
import { createLocks, createStorage, failure } from './test-writes.ts'

// Somebody fills in rows on a phone (decision 0024, section 10.7): types into the fields, puts the box away in every way
// there is, saves with one touch or two, goes back with the button of the phone, throws a row away or leaves it in the
// table, opens a plot that is not there, while answers come late or not at all and the page is loaded again. These hold
// whatever happens:
// - a row is saved with what stood on its page when they last saw it, field by field, and once;
// - no row is saved while its page is open, nor one that nobody has begun or said to be meant, nor one thrown away;
// - what was typed into a field stands there however the box was closed; only "Vazgeç" drops it;
// - two touches do what one does;
// - a row with a field that is red is not saved, wherever they are;
// - where the plot says how high its trees are, that is saved, but for what they have typed there;
// - in a table filtered by a plot the next row begins with the parcel of the row before if that is of the same plot;
// - a column that is taken away meanwhile keeps no row from being saved: what they had typed there is listed;
// - a row they have begun is saved, or it stands in the table and is said not to be.

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clockOfPage.begin((now) => vi.spyOn(performance, 'now').mockImplementation(now))
})
afterEach(() => {
  vi.useRealTimers()
})
vi.setConfig({ testTimeout: 60_000 })

const FIELDS = {
  ...{ 'Ağaç no': 'tree_no', Bölge: 'plot_of', Parsel: 'plot', Tür: 'species', Boy: 'height' },
} as const
type Name = keyof typeof FIELDS
const NAMES = Object.keys(FIELDS) as readonly Name[]
const KEPT = new Set<string>(['grove', 'line', 'note', ...Object.values(FIELDS)])
const VIEW: GridView = openingView({
  view: {
    ...PLANTING,
    columns: PLANTING.columns.filter(({ path }) => KEPT.has(path)),
    create: {
      label: { tr: 'Ağaç' },
      carry: [{ path: 'species' }, { path: 'plot_of', with: ['plot', 'height'] }],
      ...{ next: 'tree_no', preset: [] },
    },
  },
})
/** The same where a plot says how high its trees are (section 5.1). */
const GIVING: GridView = {
  ...openingView({ plot: PLOT_OPENS_GIVING, view: VIEW }),
  create: {
    label: { tr: 'Ağaç' },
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
/** B-9 says what was typed when it was opened. */
const TALL: Readonly<Record<string, number>> = { 'B-1': 501 }
const tallIn = (one: Option | undefined): number | undefined =>
  (one?.gives as { readonly tall?: number } | undefined)?.tall ?? TALL[one?.label ?? '']
const TEXTS: Readonly<Record<Name, readonly string[]>> = {
  'Ağaç no': ['W01', 'W02', 'W10', 'A7'],
  Bölge: ['B-1', 'B-2', 'B-9'],
  Parsel: ['P-1', 'P-2', 'P-7'],
  Tür: ['Meşe', 'Çam'],
  Boy: ['8', '12', 'geniş'],
}

/** Of any other the server says whether there is such a record. */
const READ_AT_ONCE: ReadonlySet<Name> = new Set(['Ağaç no', 'Tür', 'Boy'])

function dice(seed: number): (sides: number) => number {
  let state = seed * 7919 + 17
  return (sides) => {
    state = (state * 48_271) % 2_147_483_647
    return state % sides
  }
}
interface Shown {
  readonly text: string
  /** Not what a record can have: it is refused, asked about, or missing. */
  readonly isRefused: boolean
}
type Row = Readonly<Record<Name, Shown>>
/** After a page that is loaded again, until the server says what it is called: which one it is is not told. */
const UNNAMED = 'Listeden seçtiğiniz kayıt'
const plain = (text: string): string => text.replace(/ m$/, '').replace(/\?$/, '')

class Finger {
  #woods!: OpeningTable
  readonly #roll: (sides: number) => number
  readonly #trail: string[] = []
  readonly #tab = { storage: createStorage(), locks: createLocks() }
  readonly #kept = noTrees()
  #added = new Map<string, readonly Option[]>()
  #made = openingServer(this.#added)
  /** As the page of the row was when they last saw it. */
  readonly #seen = new Map<string, Row>()
  readonly #begun = new Set<string>()
  /** Pressed "Kaydet" on: it is meant, whatever is in it. */
  readonly #taken = new Set<string>()
  /** What they have typed into it that stands there. */
  readonly #typed = new Map<string, Set<Name>>()
  /** The last of it that could be read, of a field that is read at once: with a red text dropped that stands there. */
  readonly #readable = new Map<string, string>()
  readonly #dropped = new Set<string>()
  readonly #requests = new Map<string, string>()
  readonly #saved = new Map<string, Opened['values']>()
  #openings = 0
  #held: (() => void)[] = []
  #isSlow = false
  counts = { saved: 0, twice: 0, back: 0, loaded: 0, dropped: 0, stayed: 0, linked: 0, taken: 0 }

  readonly #isGiving: boolean
  /** The table shows only the trees of B-1. */
  readonly #isFiltered: boolean
  /** Columns that were taken away since, by their fields; `null`: none is. */
  readonly #gone: Set<string> | null
  apart = 0
  given = 0
  asked = 0
  led = 0

  constructor(
    roll: (sides: number) => number,
    isGiving = false,
    isFiltered = false,
    isLosing = false,
  ) {
    this.#roll = roll
    this.#gone = isLosing ? new Set() : null
    this.#isGiving = isGiving
    this.#isFiltered = isFiltered
  }
  #fail(what: string): never {
    throw new Error([what, ...this.#trail.slice(-Number(process.env['TRAIL'] ?? 25))].join('\n  '))
  }
  #one<T>(all: readonly T[]): T {
    const found = all[this.#roll(all.length)]
    if (found === undefined) throw new Error('nothing to choose from')
    return found
  }
  readonly #wait = (): Promise<void> =>
    this.#isSlow
      ? new Promise((resolve) => {
          this.#held.push(resolve)
        })
      : Promise.resolve()

  async open(): Promise<void> {
    this.#openings = 0
    this.#woods = await openPhone({
      gives: (one) => {
        const tall = this.#isGiving ? tallIn(one) : undefined
        return tall === undefined ? undefined : { tall }
      },
      ...{
        made: this.#made,
        view: this.#isGiving ? GIVING : VIEW,
        tab: this.#tab,
        kept: this.#kept,
      },
      ...(this.#isFiltered ? { given: { plot_of: 'b1' } } : {}),
      ...{ beforeNames: this.#wait, beforeNew: this.#wait },
      refusesNew: (values, id) => {
        const unknown = Object.keys(values).filter((path) => this.#gone?.has(path))
        if (unknown.length > 0) {
          const fields = unknown.map((path) => ({ path, code: 'unknown_field' }))
          return { code: 'unknown_field', recordRefusal: { fields } }
        }
        const numberOf = (one: Opened['values']): string =>
          JSON.stringify([one['plot_of'], one['plot'] ?? null, one['tree_no']])
        const isTaken = [...this.#saved].some(
          ([other, one]) => other !== id && numberOf(one) === numberOf(values),
        )
        const taken = failure('key_taken', { recordRefusal: {} })
        if (!isTaken || taken.ok) {
          this.#saved.set(id, values)
          return undefined
        }
        this.counts.taken += 1
        return taken.error
      },
    })
  }

  /** The row whose page is open. */
  #record(): string | null {
    return page()?.querySelector<HTMLElement>('[data-row-page]')?.dataset['rowPage'] ?? null
  }
  #row(): Row {
    return Object.fromEntries(
      NAMES.map((name): [Name, Shown] => {
        const line = field(name)
        const isRefused = ['is-refused', 'is-asks'].some((look) => line.classList.contains(look))
        return [name, { text: plain(says(name)), isRefused }]
      }),
    ) as unknown as Row
  }
  #textOf(name: Name, value: unknown): string {
    if (value === undefined || value === null) return ''
    if (name === 'Bölge' || name === 'Parsel') {
      const { id } = value as { readonly id: string }
      const all = [...(LISTS[FIELDS[name]] ?? []), ...(this.#added.get(FIELDS[name]) ?? [])]
      return all.find((one) => one.id === id)?.label ?? `? ${id}`
    }
    if (name === 'Tür') return value === 'oak' ? 'Meşe' : 'Çam'
    return typeof value === 'number' || typeof value === 'string' ? String(value) : '?'
  }
  #tallOf(plot: string): number | undefined {
    const plots = [...(LISTS['plot_of'] ?? []), ...(this.#added.get('plot_of') ?? [])]
    return tallIn(plots.find(({ label }) => label === plot))
  }
  /** After everything that is done: what was sent, and what stands on the page. */
  #look(): void {
    const record = this.#record()
    if (record !== null) this.#seen.set(record, this.#row())
    for (const { id, requestId, values } of this.#woods.opened.slice(this.#openings)) {
      const body = JSON.stringify([id, values])
      const before = this.#requests.get(requestId)
      if (before !== undefined && before !== body) this.#fail('another body for the same request')
      this.#requests.set(requestId, body)
      if (before !== undefined) continue
      if (id === record) this.#fail(`${id} was sent, and its page is open`)
      if (this.#dropped.has(id)) this.#fail(`${id} was sent, and was thrown away`)
      if (!this.#begun.has(id)) this.#fail(`${id} was sent, and nobody has begun it`)
      const seen = this.#seen.get(id)
      if (seen === undefined) this.#fail(`${id} was sent, and nobody has seen it`)
      for (const name of NAMES) {
        const said = this.#textOf(name, values[FIELDS[name]])
        // Also where it was red: a number that was asked about is there by now, and any other text never goes.
        const { text } = seen[name]
        if (this.#gone?.has(FIELDS[name]) === true && said === '') continue
        if (this.#isGiving && name === 'Boy' && this.#typed.get(id)?.has(name) !== true) {
          const plot = this.#textOf('Bölge', values['plot_of'])
          const tall = this.#tallOf(plot)
          if (tall !== undefined && TALL[plot] === undefined) this.asked += 1
          if (tall !== undefined && said !== String(tall))
            this.#fail(`${id} was sent with ${said}, and its plot says ${String(tall)}`)
          if (tall !== undefined) this.given += 1
          // What the row before had, where nobody knew yet that the plot says nothing.
          if (tall !== undefined || text === '') continue
        }
        const isRight = said === text || text === UNNAMED
        if (!isRight)
          this.#fail(`${name} of ${id} was sent as "${said}", and "${text}" stood there`)
      }
    }
    this.#openings = this.#woods.opened.length
  }

  async step(): Promise<void> {
    if (this.#gone !== null && this.#gone.size < 2 && this.#roll(20) === 0) {
      const field = this.#one(['species', 'height'])
      this.#gone.add(field)
      this.#trail.push(`the column ${field} is taken away`)
    }
    const what = this.#one(window_() !== null ? WINDOW : page() === null ? TABLE : PAGE)
    await this[what]()
    this.#look()
    if (this.#roll(3) > 0) await settle()
    this.#look()
  }

  add(): void {
    const last = this.#woods.under().at(-1)?.id
    add()
    this.#trail.push(`a new row: ${this.#record() ?? 'none'}`)
    if (last !== this.#record()) this.#checkLed(last, true)
  }
  /** What a new row begins with; `last`: the one before it. */
  #checkLed(last: string | undefined, isByButton: boolean): void {
    if (!this.#isFiltered || this.#record() === null) return
    const now = this.#row()
    const row = last === undefined ? undefined : this.#seen.get(last)
    if (last !== undefined && row === undefined) return
    const waits = this.#woods.writes.seen().cellAt(last ?? '', { field: 'plot_of' })
    const isUnknown =
      waits !== undefined && waits.value === undefined && waits.look?.parts[0]?.id === undefined
    const plot = row?.['Bölge']
    if (isUnknown || plot?.isRefused === true) return
    if ([plot?.text, row?.Parsel.text, now.Parsel.text].includes(UNNAMED)) return
    const isSame = !isByButton || plot?.text === 'B-1'
    const came = isSame ? (row?.Parsel.text ?? '') : ''
    if (now.Parsel.text !== came)
      this.#fail(`it begins with the parcel "${now.Parsel.text}", and not "${came}"`)
    if (came !== '') this.led += 1
  }
  tapRow(): void {
    const drafts = this.#woods.under().map(({ isNew }, at) => (isNew === 'draft' ? at : -1))
    const rows = drafts.filter((at) => at !== -1)
    if (rows.length === 0) {
      this.add()
      return
    }
    clockOfPage.later()
    touch(numberCell(this.#one(rows)))
    this.#trail.push(`a touch on a row: ${this.#record() ?? 'none'}`)
  }
  fill(
    name = this.#one(NAMES),
    text = this.#one(TEXTS[name]),
    end = this.#one(['Tamam', 'Tamam', 'twice', 'beside', 'back', 'Vazgeç', 'next'] as const),
  ): void {
    const record = this.#record()
    if (record === null) return
    const before = this.#row()[name]
    const chosen = this.#woods.writes.seen().cellAt(record, { field: FIELDS[name] })?.value
    clockOfPage.later()
    openField(name)
    if (box() === null) this.#fail(`${name} did not open`)
    // The same text once more is none, as far as a box can tell.
    const isTyped = box()?.value !== text
    typeInto(text)
    this.#trail.push(`${record}: ${name} ${text}, ${end}`)
    if (end === 'back') {
      const how = this.#one(BACK_WAYS)
      this.#trail.push(`  by ${how}`)
      BACK[how]()
      this.counts.back += 1
    } else if (end === 'beside') {
      const dialog = sheet()
      clockOfPage.later()
      if (dialog !== null) touch(dialog)
    } else if (end === 'next') {
      tap(sheet(), 'Sonraki alan')
      if (sheet() !== null) tap(sheet(), 'Tamam')
    } else if (end === 'twice') tapTwice(sheet(), 'Tamam')
    else tap(sheet(), end)
    if (sheet() !== null) this.#fail('the sheet is open still')
    if (this.#record() !== record) this.#fail('the page is another one now')
    const now = this.#row()[name]
    const isDropped = end === 'Vazgeç'
    if (!isDropped && isTyped) this.#type(record, name)
    if (
      !isDropped &&
      !now.isRefused &&
      READ_AT_ONCE.has(name) &&
      this.#typed.get(record)?.has(name)
    )
      this.#readable.set(`${record} ${name}`, text)
    if (isDropped && before.isRefused) this.#untype(record, name, now.text)
    // What could not be saved there goes with "Vazgeç" as well, unless it came along.
    const isGiven =
      this.#isGiving && name === 'Boy' && before.text === '' && !this.#typed.get(record)?.has(name)
    // The plot has said it meanwhile, and nobody has typed anything there.
    if (isDropped && isGiven && now.text === String(this.#tallOf(this.#row()['Bölge'].text))) return
    // Until the server had said what it is called only that it was chosen was told. It is the same record.
    if (isDropped && before.text === UNNAMED && typeof chosen === 'string')
      if (now.text === this.#textOf(name, { id: chosen })) return
    if (isDropped ? !before.isRefused && now.text !== before.text : now.text !== text)
      this.#fail(`${name}: "${now.text}" stands there`)
  }
  /** Two rows with one number: by chance they come together too seldom. */
  async sameTwice(): Promise<void> {
    for (let row = 0; row < 2; row += 1) {
      this.add()
      this.#look()
      for (const [name, text] of [
        ['Bölge', 'B-1'],
        ['Ağaç no', 'W01'],
        ['Tür', 'Meşe'],
      ] as const) {
        this.fill(name, text, 'Tamam')
        await settle()
        this.#look()
      }
      this.save()
      this.#look()
      await settle()
      this.#look()
    }
    if (this.counts.taken === 0) this.#fail('nobody has said that the number is taken')
  }
  #type(record: string, name: Name): void {
    this.#begun.add(record)
    this.#typed.set(record, new Set([...(this.#typed.get(record) ?? []), name]))
  }
  /**
   * Red, and dropped. What they had typed there before it stands again, and is still theirs, whatever the plot says; else
   * nothing of theirs does, and with nothing else in it the row is as good as new, and may go with the page.
   */
  #untype(record: string, name: Name, now: string): void {
    const readable = this.#readable.get(`${record} ${name}`)
    if (readable !== undefined && this.#gone?.has(FIELDS[name]) !== true) {
      if (now !== readable)
        this.#fail(`${name}: "${now}" stands there, and they had typed ${readable}`)
      return
    }
    const own = this.#typed.get(record)
    own?.delete(name)
    if (own?.size === 0 && !this.#taken.has(record)) this.#begun.delete(record)
  }
  #save(name: 'Kaydet' | 'Kaydet ve sıradaki', within: 'page' | 'question'): void {
    const record = this.#record()
    if (record === null) return
    const before = this.#openings
    const isTwice = this.#roll(2) === 0
    ;(isTwice ? tapTwice : tap)(within === 'page' ? page() : question(), name)
    if (isTwice) this.counts.twice += 1
    const now = this.#record()
    this.#trail.push(`${record}: ${name}${isTwice ? ' twice' : ''}, then ${now ?? 'the table'}`)
    if (now === record) {
      if (!NAMES.some((one) => this.#row()[one].isRefused))
        this.#fail('it was not taken, and nothing is said to be wrong')
      return
    }
    if (now !== null) this.#checkLed(record, false)
    this.#begun.add(record)
    this.#taken.add(record)
    if (this.#woods.opened.length > before + 1) this.#fail('more than one row was sent')
    if (name === 'Kaydet' && now !== null) this.#fail('the page is still there')
  }
  save(): void {
    this.#save('Kaydet', 'page')
  }
  next(): void {
    this.#save('Kaydet ve sıradaki', 'page')
  }
  leave(): void {
    const record = this.#record()
    if (record === null) return
    const how = this.#one(['X', ...BACK_WAYS] as const)
    if (how === 'X') tap(page(), 'Kapat')
    else BACK[how]()
    this.#trail.push(`${record}: away by ${how}`)
    if (question() === null) {
      if (this.#record() !== null) this.#fail('the page is still there, and nothing is asked')
      if (this.#begun.has(record)) this.#fail('it was begun, and nothing was asked')
      return
    }
    const answers = [...(question()?.querySelectorAll('button') ?? [])].map(
      (one) => one.textContent,
    )
    const answer = this.#one(answers)
    this.#trail.push(`  ${answer}`)
    if (answer === 'Kaydet') this.#save('Kaydet', 'question')
    else tap(question(), answer)
    if (answer === 'Dön' && this.#record() !== record) this.#fail('they are not back')
    if (answer === 'Tabloda dursun') this.counts.stayed += 1
    if (answer === 'Satırdan vazgeç') {
      this.#dropped.add(record)
      this.counts.dropped += 1
    }
  }
  openWindow(): void {
    const open = [...onPage().querySelectorAll('button')].find(
      (one) => one.textContent === 'Yeni Bölge aç',
    )
    if (open === undefined) return
    clockOfPage.later()
    touch(open)
    this.#trail.push('the window of a plot')
  }
  async fillWindow(): Promise<void> {
    const [input, tall] = window_()?.querySelectorAll('input') ?? []
    if (input === undefined) return
    const fillIn = (element: HTMLInputElement, value: string): void => {
      act(() => {
        // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the element
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        set?.call(element, value)
        element.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    fillIn(input, '1')
    if (tall !== undefined && this.#roll(3) > 0) fillIn(tall, String(600 + this.#roll(99)))
    await settle()
    act(() => {
      vi.advanceTimersByTime(1_200)
    })
    await settle()
    const isThere = [...(window_()?.querySelectorAll('button') ?? [])].some(
      (one) => one.textContent === 'Aç',
    )
    if (!isThere) return
    tapTwice(window_(), 'Aç')
    this.#trail.push('the plot is opened')
    await settle()
    this.counts.linked += 1
  }
  leaveWindow(): void {
    BACK[this.#one(BACK_WAYS)]()
    this.#trail.push('back from the window')
    if (question() !== null) this.#fail('back from the window has asked about the row')
    const own = [...document.querySelectorAll('dialog[open]')].at(-1)
    const leave = [...(own?.querySelectorAll('button') ?? [])].find(
      (one) => one.textContent === 'Vazgeç' || one.textContent === 'Bırak',
    )
    if (window_() !== null && leave !== undefined) touch(leave)
  }
  slow(): void {
    this.#isSlow = !this.#isSlow
    this.#trail.push(this.#isSlow ? 'answers are late' : 'answers come')
    if (!this.#isSlow) this.#release()
  }
  #release(): void {
    const held = this.#held
    this.#held = []
    for (const go of held) go()
  }
  line(): void {
    const isGone = this.#woods.answer !== null
    this.#woods.answer = isGone ? null : { code: 'network_error' }
    this.#trail.push(isGone ? 'the connection is back' : 'the connection is gone')
    if (isGone)
      act(() => {
        this.#woods.writes.store.wake()
      })
  }
  async renew(): Promise<void> {
    this.#trail.push('the list is read again')
    const before = this.#record()
    await this.#woods.renew()
    if (this.#record() !== before) this.#fail('the page has gone with the list')
  }
  async load(): Promise<void> {
    this.#trail.push('the page is loaded again')
    this.counts.loaded += 1
    const before = [...this.#begun].filter(
      (id) => !this.#dropped.has(id) && !this.#woods.opened.some((one) => one.id === id),
    )
    window.dispatchEvent(new Event('pagehide'))
    this.#woods.stores.stop()
    this.#held = []
    this.#tab.locks.releaseAll()
    this.#isSlow = false
    await this.open()
    await settle()
    const there = new Set(this.#woods.writes.seen().newRows.map(({ record }) => record))
    for (const id of before)
      if (!there.has(id) && !this.#requests.has(id) && !this.#saved.has(id))
        this.#fail(`${id} was lost with the page`)
  }

  /** What they have typed in a column that is gone is at the server, or it is listed, or it waits in a row that is. */
  #checkApart({ problems, newRows }: ReturnType<OpeningTable['writes']['seen']>): void {
    for (const [id, typed] of this.#typed)
      for (const name of typed) {
        const field = FIELDS[name]
        const text = this.#seen.get(id)?.[name].text ?? ''
        if (this.#gone?.has(field) !== true || this.#dropped.has(id) || text === '') continue
        const isListed = problems.some(
          ({ record, cells }) =>
            record === id &&
            cells.some(({ spot, text: own }) => spot.field === field && own === text),
        )
        const row = newRows.find(({ record, openedAt }) => record === id && openedAt === null)
        const isWaiting = row?.cells.some(
          ({ spot, value }) => spot.field === field && this.#textOf(name, value) === text,
        )
        if (isListed) this.apart += 1
        else if (isWaiting !== true && this.#textOf(name, this.#saved.get(id)?.[field]) !== text)
          this.#fail(`${name} ${text} of ${id} is lost`)
      }
  }

  async finish(): Promise<void> {
    this.#trail.push('the end')
    if (window_() !== null) this.leaveWindow()
    if (page() !== null) {
      tap(page(), 'Kapat')
      const keep = [...(question()?.querySelectorAll('button') ?? [])][0]
      if (keep !== undefined) tap(question(), keep.textContent)
    }
    this.#look()
    this.#isSlow = false
    this.#woods.answer = null
    for (let i = 0; i < 6; i += 1) {
      this.#release()
      act(() => {
        this.#woods.writes.store.wake()
      })
      await act(() => this.#woods.clock.pass(30_000))
      await settle()
    }
    this.#look()
    const { newRows, stuckRows } = this.#woods.writes.seen()
    for (const id of this.#begun) {
      if (this.#dropped.has(id) || this.#saved.has(id)) continue
      if (!newRows.some(({ record }) => record === id)) this.#fail(`${id} is nowhere`)
      if (!stuckRows.has(id)) this.#fail(`${id} is not saved, and nothing says so`)
      if (isHeldByGone(this.#woods.writes.seen(), id, (field) => this.#gone?.has(field) === true))
        this.#fail(`${id} is not saved, and only a column that is gone is wrong in it`)
    }
    this.#checkApart(this.#woods.writes.seen())
    this.counts.saved = this.#saved.size
  }
}
const TABLE = ['add', 'add', 'add', 'tapRow', 'tapRow', 'line', 'slow', 'load', 'renew'] as const
const PAGE = [
  ...(['fill', 'fill', 'fill', 'fill', 'fill', 'fill', 'save', 'next', 'next', 'next'] as const),
  ...(['leave', 'openWindow', 'openWindow', 'slow', 'line', 'renew'] as const),
  ...(['load'] as const),
] as const
const WINDOW = ['fillWindow', 'fillWindow', 'leaveWindow', 'slow'] as const

/** Of a longer run: `PHONE_SEEDS=200`, or `PHONE_SEEDS=101-200`; `46-46` is that one alone. */
const [LAST = 16, FIRST = 1] = (process.env['PHONE_SEEDS'] ?? '16')
  .split('-')
  .map(Number)
  .toReversed()
const SEEDS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i)
const STEPS = 60

describe('a row on the page of a phone is saved as it was seen, once, or it is still there', () => {
  const total = {
    ...{ saved: 0, twice: 0, back: 0, loaded: 0, dropped: 0, stayed: 0, linked: 0, taken: 0 },
  }
  const run = async (seed: number, begin: (finger: Finger) => Promise<void>): Promise<void> => {
    const finger = new Finger(dice(seed))
    await finger.open()
    await begin(finger)
    for (let i = 0; i < STEPS; i += 1) await finger.step()
    await finger.finish()
    for (const name of Object.keys(total) as (keyof typeof total)[])
      total[name] += finger.counts[name]
  }
  it.each(SEEDS)('whatever happens meanwhile (%i)', (seed) => run(seed, () => Promise.resolve()))
  it.each(SEEDS.filter((_, i) => i % 4 === 0))(
    'whatever happens after a number was taken (%i)',
    (seed) => run(seed, (finger) => finger.sameTwice()),
  )
  // A few of them alone need not come across everything.
  it.skipIf(SEEDS.length < 16)('and all of that has happened', () => {
    if (total.saved < SEEDS.length || Object.values(total).includes(0))
      throw new Error(JSON.stringify(total))
  })
})

describe('the same where the plot says how high its trees are', () => {
  let [given, asked] = [0, 0]
  it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
    const finger = new Finger(dice(seed), true)
    await finger.open()
    for (let i = 0; i < STEPS; i += 1) await finger.step()
    await finger.finish()
    given += finger.given
    asked += finger.asked
  })
  it.skipIf(SEEDS.length < 16)('and that has happened', () => {
    if (given < SEEDS.length / 2 || asked === 0)
      throw new Error(`${String(given)}, ${String(asked)}`)
  })
})

describe('the same while columns are taken away', () => {
  let apart = 0
  it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
    const finger = new Finger(dice(seed), seed % 2 === 0, false, true)
    await finger.open()
    for (let i = 0; i < STEPS; i += 1) await finger.step()
    await finger.finish()
    apart += finger.apart
  })
  it.skipIf(SEEDS.length < 16)('and that has happened', () => {
    if (apart === 0) throw new Error(String(apart))
  })
})

describe.each([true, false])(
  'the same in a table filtered by a plot (it gives: %s)',
  (isGiving) => {
    let led = 0
    it.each(SEEDS)('whatever happens meanwhile (%i)', async (seed) => {
      const finger = new Finger(dice(seed), isGiving, true)
      await finger.open()
      for (let i = 0; i < STEPS; i += 1) await finger.step()
      await finger.finish()
      led += finger.led
    })
    it.skipIf(SEEDS.length < 16)('and a parcel has come along', () => {
      if (led === 0) throw new Error(String(led))
    })
  },
)

// The name of a plot that came with the filter was told between their last look and the box, which they left again.
it.each([355, 443])('found once in a filtered table (%i)', async (seed) => {
  const finger = new Finger(dice(seed), true, true)
  await finger.open()
  for (let i = 0; i < STEPS; i += 1) await finger.step()
  await finger.finish()
})
