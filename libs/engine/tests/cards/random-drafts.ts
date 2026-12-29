/** What somebody does to a card, drawn at random: only what a page would let them. */
import type { CardDesign } from '../../src/index.ts'
import type { Random } from '../db/random-world.ts'
import { put, removeBox, take } from './arrange-card-fixture.ts'
import type { DraftCard, DraftTab } from './arrange-card-fixture.ts'
import { pick, shuffled } from './random-cards.ts'

type DraftBox = DraftTab['boxes'][number]
const isOpen = ({ id }: DraftBox): boolean => id === 'rest' || id === 'custom'

/** Changes the draft in some ways one after the other; `called`: how the names it gives begin. */
export function doSome(next: Random, draft: DraftCard, design: CardDesign, called = 'made'): void {
  const told = [...design.tabs.flatMap(({ boxes }) => boxes.flatMap(({ fields }) => fields))]
  const all = [...told, ...design.hidden]
  const tables = new Set(all.flatMap(({ name, table }) => (table === true ? [name] : [])))
  const added = new Set(all.flatMap(({ name, custom }) => (custom === true ? [name] : [])))
  const plain = all.map(({ name }) => name).filter((name) => !tables.has(name))
  let n = 0
  const label = (): string => {
    n += 1
    return `${called} ${String(n)}`
  }
  const some = (): readonly string[] => shuffled(next, plain).slice(0, 1 + Math.floor(next() * 3))
  const boxes = (): readonly DraftBox[] => draft.tabs.flatMap((tab) => tab.boxes)
  const openTo = (): readonly DraftBox[] =>
    boxes().filter(({ fields }) => !fields.some((name) => tables.has(name)))
  const newBox = (names: readonly string[]): DraftBox => ({
    ...{ id: null, label: label(), fields: take(draft, ...names) },
    ...(next() < 0.2 ? { off: true } : {}),
  })
  const home = (names: readonly string[]): void => {
    for (const name of names) put(draft, added.has(name) ? 'custom' : 'rest', name)
  }
  const removal = (): void => {
    const gone = pick(next, openTo())
    if (!isOpen(gone) && gone.id !== null) home(removeBox(draft, gone.id))
  }
  const ways: readonly (() => void)[] = [
    () => {
      const names = take(draft, ...some())
      const box = pick(next, openTo())
      box.fields = box.fields.toSpliced(Math.floor(next() * 4), 0, ...names)
    },
    () => {
      draft.hidden = [...take(draft, ...some()), ...draft.hidden]
    },
    () => {
      const [name] = shuffled(next, draft.hidden)
      if (name === undefined) return
      if (tables.has(name)) pick(next, draft.tabs).boxes.push(newBox([name]))
      else home(take(draft, name))
    },
    () => {
      const box = newBox(some())
      const tab = pick(next, draft.tabs)
      tab.boxes = tab.boxes.toSpliced(Math.floor(next() * 3), 0, box)
    },
    () => {
      draft.tabs.push({ id: null, label: label(), boxes: [newBox(some())] })
    },
    removal,
    removal,
    removal,
    () => {
      const [first, ...others] = draft.tabs
      const gone = others.splice(Math.floor(next() * others.length), 1)
      first?.boxes.push(...gone.flatMap((tab) => tab.boxes))
      draft.tabs = [...(first === undefined ? [] : [first]), ...others]
    },
    () => {
      const [first, ...others] = draft.tabs
      draft.tabs = [...(first === undefined ? [] : [first]), ...shuffled(next, others)]
    },
    () => {
      const tab = pick(next, draft.tabs)
      tab.boxes = [...shuffled(next, tab.boxes)]
    },
    () => {
      const moved = pick(next, boxes())
      if (isOpen(moved)) return
      for (const tab of draft.tabs) tab.boxes = tab.boxes.filter((box) => box !== moved)
      pick(next, draft.tabs).boxes.push(moved)
    },
    () => {
      const box = pick(next, boxes())
      if (box.id !== 'custom') box.off = box.off !== true
    },
    () => {
      const one = pick(next, [...draft.tabs, ...boxes()])
      if (one.id !== 'general' && !('fields' in one && isOpen(one))) one.label = label()
    },
  ]
  for (let i = 0; i < 1 + Math.floor(next() * 5); i += 1) pick(next, ways)()
}
