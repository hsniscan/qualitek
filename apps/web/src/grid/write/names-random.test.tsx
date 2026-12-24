import { act } from 'react'
import { afterEach, beforeEach, describe, it, vi } from 'vitest'
import { all, cellAt, click, hand, press, query, setupGrid } from '../test-support.tsx'
import type { GridView } from '../types.ts'
import { GROUPS, LISTS, openGroups, type Grouped } from './test-groups.tsx'
import { box, placeOf, settle, typeInto } from './test-table.tsx'

// Somebody writes numbers and names into cells that somebody else changes as well (decision 0024, sections 3 and 4):
// typed in two halves with the list of the first still there, chosen with the arrows and with a press, emptied,
// written again over a question that waits for its answer, and answered in the list of what was not saved. Two rules
// hold: what is saved is what the person has typed or chosen in sight of it, and nothing that the other one wrote is
// written over unless this person has seen it on the screen.

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})
vi.setConfig({ testTimeout: 30_000 })

const NAMES = ['1. bekçi', '2. bekçi', 'Sahibi'] as const
type Name = (typeof NAMES)[number]
const KEPT = new Set(['grove', 'line', 'tree_no', 'guards[0]', 'guards[1]', 'owner'])
const VIEW: GridView = { ...GROUPS, columns: GROUPS.columns.filter(({ path }) => KEPT.has(path)) }
const ROWS = [2, 3] as const
const SLOTS: Readonly<Partial<Record<Name, number>>> = { '1. bekçi': 0, '2. bekçi': 1 }
const optionsOf = (name: Name): (typeof LISTS)[string] =>
  LISTS[name === 'Sahibi' ? 'owner' : 'guards'] ?? []

interface Item {
  readonly slot?: number
  readonly label?: string
}

function dice(seed: number): (sides: number) => number {
  let state = seed * 7919 + 17
  return (sides) => {
    state = (state * 48_271) % 2_147_483_647
    return state % sides
  }
}

class Two {
  readonly #roll: (sides: number) => number
  readonly #trail: string[] = []
  /** By cell: every id they have typed or chosen for it; null: they have emptied it. */
  readonly #meant = new Map<string, Set<string | null>>()
  /** What the other one has written that was on the screen of this one. */
  readonly #seen = new Set<string>()
  #others = 0
  /** Seen by the server, where nothing can be thrown: the queue would take it for a fault of that. */
  #wrong: string | null = null
  #woods: Grouped | null = null

  constructor(roll: (sides: number) => number) {
    this.#roll = roll
  }
  get woods(): Grouped {
    if (this.#woods === null) throw new Error('no table')
    return this.#woods
  }
  #fail(what: string): never {
    throw new Error(`${what}\n  ${this.#trail.slice(-30).join('\n  ')}`)
  }
  #note(what: string): void {
    this.#trail.push(what)
  }
  #pick<T>(from: readonly T[]): T | undefined {
    return from[this.#roll(Math.max(1, from.length))]
  }
  #mean(row: number, name: Name, id: string | null): void {
    const key = `${String(row)} ${name}`
    this.#meant.set(key, (this.#meant.get(key) ?? new Set()).add(id))
  }
  /** Everything on the page, also what lies over the table. */
  #look(): void {
    if (this.#wrong !== null) this.#fail(this.#wrong)
    if (all('[role="grid"]').length === 0) this.#fail('the page is gone')
    for (const [text] of document.body.textContent.matchAll(/X-\d+;/g)) this.#seen.add(text)
  }

  /** The server writes: that is where one may write over the other. */
  #written(row: number, name: Name, id: string | null, before: string): void {
    this.#note(`  saved: ${String(id)} over ${before} in ${String(row)} ${name}`)
    if (this.#meant.get(`${String(row)} ${name}`)?.has(id) !== true)
      this.#wrong ??= `${String(id)} was saved in ${String(row)} ${name}: nobody meant that`
    if (before.startsWith('X-') && !this.#seen.has(before))
      this.#wrong ??= `${before} was written over, and was never on the screen`
  }
  async begin(): Promise<void> {
    const labelIn = (value: unknown, slot: number | undefined): string => {
      const { name, items = [] } = (value ?? {}) as { name?: string; items?: readonly Item[] }
      return name ?? items.find((one) => one.slot === slot)?.label ?? ''
    }
    const woods = await openGroups({
      ...{ view: VIEW, total: 20 },
      refuses: (changes, before) => {
        const { record } = this.woods.sent.at(-1) ?? { record: '' }
        const row = Number(record.slice('tree-'.length))
        const { owner, guards } = changes as {
          readonly owner?: string | null
          readonly guards?: { readonly set: readonly { slot: number; id: string | null }[] }
        }
        if (owner !== undefined)
          this.#written(row, 'Sahibi', owner, labelIn(before['owner'], undefined))
        for (const { slot, id } of guards?.set ?? [])
          this.#written(row, NAMES[slot] ?? 'Sahibi', id, labelIn(before['guards'], slot))
        return undefined
      },
    })
    this.#woods = woods
  }

  /** Lists and names that were asked for are answered at once, or when it is their turn. */
  async #answers(): Promise<void> {
    const { asked } = this.woods
    await act(async () => {
      for (const answer of asked.held?.splice(0) ?? []) answer()
      await Promise.resolve()
    })
    if (this.#roll(2) === 0) asked.held = asked.held === null ? [] : null
    await settle()
    this.#look()
  }
  async #pause(ms: number): Promise<void> {
    act(() => {
      vi.advanceTimersByTime(ms)
    })
    await settle()
    this.#look()
  }

  async #byOther(
    row: number = this.#pick(ROWS) ?? 2,
    name = this.#pick(NAMES) ?? 'Sahibi',
    isRead = this.#roll(2) === 0,
  ): Promise<void> {
    this.#others += 1
    // So that no number is a part of another one.
    const label = `X-${String(this.#others)};`
    this.#note(`the other one: ${label} in ${String(row)} ${name}`)
    const { values } = this.woods.rowAtServer(row)
    const slot = SLOTS[name]
    const { items = [] } = (values['guards'] ?? {}) as { readonly items?: readonly Item[] }
    const item = { link: label, id: label, key: label, label, slot }
    this.woods.byOther(
      row,
      slot === undefined
        ? { owner: { id: label, name: label } }
        : { guards: { items: [...items.filter((one) => one.slot !== slot), item] } },
    )
    if (isRead) {
      this.#note('  read again')
      await this.woods.renew()
      await settle()
    }
    this.#look()
  }

  /** The other one has written there, and this one empties it before that is on the screen. */
  async #empty(row: number, name: Name): Promise<void> {
    if (this.#roll(2) === 0) await this.#byOther(row, name, false)
    click(cellAt(row, placeOf(name)))
    this.#look()
    this.#note(`Delete in ${String(row)} ${name}`)
    this.#mean(row, name, null)
    press('Delete')
    await settle()
    this.#look()
    if (this.#roll(2) === 0) await this.#decide()
  }
  /** It is asked who will see it; the other one writes there, and this one writes again over the question. */
  async #again(row: number): Promise<void> {
    await this.#write(row, 'Sahibi', 'Orman B')
    if (this.#roll(2) === 0) await this.#byOther(row, 'Sahibi', true)
    await this.#write(row, 'Sahibi')
  }
  async #write(
    row: number = this.#pick(ROWS) ?? 2,
    name = this.#pick(NAMES) ?? 'Sahibi',
    wanted = this.#pick(optionsOf(name))?.label ?? '',
  ): Promise<void> {
    click(cellAt(row, placeOf(name)))
    this.#look()
    const half = 1 + this.#roll(wanted.length)
    this.#note(`${wanted.slice(0, half)} + ${wanted.slice(half)} in ${String(row)} ${name}`)
    press(wanted.slice(0, 1))
    typeInto(wanted.slice(0, half))
    this.#look()
    if (this.#roll(3) > 0) await this.#pause(200)
    if (this.#roll(4) === 0) await this.#byOther()
    typeInto(wanted)
    if (this.#roll(3) === 0) await this.#pause(100 + this.#roll(200))
    if (this.#roll(4) === 0) await this.#answers()
    await this.#end(row, name)
  }
  async #end(row: number, name: Name): Promise<void> {
    const text = box()?.value ?? ''
    const isOf = (label: string): boolean => label.toLowerCase().includes(text.toLowerCase())
    const idOf = (element: Element | null | undefined): string => {
      const label = element?.querySelector('b')?.textContent ?? ''
      if (!isOf(label)) this.#fail(`${label} was chosen, and ${text} is what was typed`)
      const isNamed = ({ values: { name: own } = {} }: (typeof LISTS)[string][number]): boolean =>
        typeof own !== 'string' || element?.textContent.includes(own) === true
      return optionsOf(name).find((one) => one.label === label && isNamed(one))?.id ?? '?'
    }
    const way = this.#roll(5)
    if (way === 0) {
      this.#note('Escape')
      press('Escape')
    } else if (way === 1) {
      const option = this.#pick([...document.querySelectorAll('.cell-list li')])
      this.#note(`presses ${option?.textContent ?? 'nothing'}`)
      if (option !== undefined) {
        const label = option.querySelector('b')?.textContent ?? ''
        // Before the press: afterwards the list is gone.
        const isMeant = isOf(label)
        if (isMeant) this.#mean(row, name, idOf(option))
        hand('pointerdown', option, { by: 'touch' })
        if (this.#roll(2) === 0) await this.#answers()
        // Whatever lies under the finger by now.
        const over = this.#pick([...document.querySelectorAll('.cell-list li')]) ?? option
        hand('click', over, { by: 'touch' })
        if (box() === null && !isMeant) this.#fail(`${label} was chosen, and ${text} is typed`)
      }
    }
    if (box() !== null) {
      for (let i = this.#roll(3); i > 0; i -= 1) press('ArrowDown')
      const marked = document.querySelector('.cell-list li.is-marked')
      this.#note(`Enter${marked === null ? '' : ` on ${marked.textContent}`}`)
      const same = optionsOf(name).filter(({ label }) => label === text)
      if (marked !== null) this.#mean(row, name, idOf(marked))
      else if (same.length === 1) this.#mean(row, name, same[0]?.id ?? '?')
      press('Enter')
      press('Escape')
    }
    await settle()
    this.#look()
  }

  /** What was not saved: its list is opened, or one of its buttons is pressed. */
  async #decide(): Promise<void> {
    const status = all('.write-problems')[0]
    if (status === undefined) return
    if (status.getAttribute('aria-expanded') !== 'true') click(status)
    this.#look()
    const buttons = all('.problem-actions button').filter(
      ({ textContent }) => textContent !== 'Hücreye git',
    )
    const button = this.#pick(buttons)
    if (button === undefined || this.#roll(3) === 0) return
    this.#note(`"${button.textContent}" of ${button.closest('.problem-line')?.textContent ?? ''}`)
    click(button)
    await settle()
    this.#look()
  }

  async step(): Promise<void> {
    const what = this.#roll(12)
    if (what < 4) await this.#write()
    else if (what === 4) await this.#again(this.#pick(ROWS) ?? 2)
    else if (what === 5) await this.#empty(this.#pick(ROWS) ?? 2, this.#pick(NAMES) ?? 'Sahibi')
    else if (what < 8) await this.#byOther()
    else if (what < 11) await this.#decide()
    else await this.#answers()
  }
  async finish(): Promise<void> {
    this.#note('the end')
    this.woods.asked.held = null
    await this.#answers()
    await act(() => this.woods.clock.pass(60_000))
    await this.#answers()
    if (this.woods.sent.length === 0) this.#fail('nothing was saved')
    query('[role="grid"]')
  }
}

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1)
const STEPS = 40

describe('two people write names into the same cells', () => {
  it.each(SEEDS)(
    'what one means is saved, and nothing of the other unseen is lost (%i)',
    async (seed) => {
      const two = new Two(dice(seed))
      await two.begin()
      for (let i = 0; i < STEPS; i += 1) await two.step()
      await two.finish()
    },
  )
})
