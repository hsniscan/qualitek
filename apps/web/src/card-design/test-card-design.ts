import { vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type {
  AppliedCard,
  ArrangedCard,
  CardDesign,
  CardEffect,
  CardRequest,
  DesignField,
} from '../api/card-design-client.ts'
import { named } from '../test/fixtures.ts'
import { yes } from '../table-design/test-design.ts'
import { nextPlace, withPut } from './box-draft.ts'
import type { Arrangeable, CardDraft } from './card-draft.ts'
import { createCardRun } from './card-run.ts'
import type { CardRun } from './card-state.ts'

// A made-up card, and "Kartı düzenle" without its looks over a server that answers what the test tells it.

export const field = (name: string, more: Partial<DesignField> = {}): DesignField => ({
  ...{ name, label: named(`Alan ${name}`) },
  ...more,
})
type Boxes = CardDesign['tabs'][number]['boxes']
export const box = (
  id: string,
  label: string | null,
  names: readonly string[],
  more: { readonly off?: true } = {},
): Boxes[number] => ({
  ...{ id, label: label === null ? null : named(label), ...more },
  fields: names.map((name) => field(name)),
})
export const tableBox = (id: string, name: string): Boxes[number] => ({
  ...{ id, label: named(`Alan ${name}`), fields: [field(name, { table: true })] },
})
/** As the server numbers what is written nowhere. */
export const nth = (kind: 'box' | 'tab', n: number): string =>
  `${kind}_${n.toString(16).padStart(12, '0')}`

/** Nobody has arranged it. */
export const DESIGN: CardDesign = {
  ...{ baseVersionId: 'version-1', isOutdated: false },
  tabs: [
    {
      ...{ id: 'general', label: null },
      boxes: [
        box(nth('box', 1), 'Yeri', ['hall', 'shaft', 'floor']),
        box(nth('box', 2), 'Yapım', ['built', 'maker']),
        tableBox(nth('box', 3), 'doors'),
        box('rest', null, ['load', 'speed', 'colour']),
        { id: 'custom', label: null, fields: [field('paint', { custom: true })] },
      ],
    },
    { id: nth('tab', 1), label: named('Kontrol'), boxes: [tableBox(nth('box', 4), 'checks')] },
  ],
  hidden: [field('old_no')],
  undo: null,
}
/** With two more tabs: "Motor" with two boxes of fields, and "Belge" with one. */
export const [CHECKS, MOTOR, PAPERS] = [nth('tab', 1), nth('tab', 2), nth('tab', 3)]
export const [POWER, HEAT] = [nth('box', 5), nth('box', 6)]
export const TABS: CardDesign = {
  ...DESIGN,
  tabs: [
    ...DESIGN.tabs,
    {
      ...{ id: MOTOR, label: named('Motor') },
      boxes: [
        box(nth('box', 5), 'Güç', ['power', 'volts']),
        box(nth('box', 6), 'Isı', ['heat'], { off: true }),
      ],
    },
    { id: PAPERS, label: named('Belge'), boxes: [box(nth('box', 7), 'Rapor', ['report'])] },
  ],
}
/** The same once somebody has saved: everything has an id of its own. */
export const saved = (design: CardDesign, version = 'version-2'): CardDesign => ({
  ...{ ...design, baseVersionId: version },
  tabs: design.tabs.map((tab) => ({
    ...{ ...tab, id: tab.id.replace('_000', '_a1b') },
    boxes: tab.boxes.map((one) => ({ ...one, id: one.id.replace('_000', '_a1b') })),
  })),
})
/** What stands where: by the names of the tabs and boxes, or their keys. */
export const shape = ({ tabs, hidden }: CardDraft): unknown => [
  ...tabs.map((tab) => [
    tab.name ?? tab.key,
    ...tab.boxes.map((one) => `${one.name ?? one.key}: ${one.fields.join(' ')}`),
  ]),
  `hidden: ${hidden.join(' ')}`,
]
/** One up or one down in its tab; as it is where there is nothing to go past. */
export function withShifted(
  design: Arrangeable,
  draft: CardDraft,
  key: string,
  way: -1 | 1,
): CardDraft {
  const own = draft.tabs.filter(({ boxes }) => boxes.some((one) => one.key === key))
  const place = nextPlace(own, key, way)
  return place === null ? draft : withPut(design, draft, key, place)
}

const NOTHING = { added: [], removed: [], renamed: [], moved: [] }
export const EFFECT: CardEffect = {
  ...{ kind: 'arrange_card', label: named('Asansör'), tabs: NOTHING },
  boxes: { ...NOTHING, closed: [], opened: [] },
  ...{ fields: { moved: [], hidden: [], shown: [] }, withoutColumn: [], endsInstallUndo: false },
}
export const effect = (more: Partial<CardEffect> = {}): ApiResult<ArrangedCard> =>
  yes({ result: 'effect', effect: { ...EFFECT, ...more } })
export const applied = (id: string): AppliedCard => ({
  ...{ id, versionId: 'version-2', at: '2026-12-29T18:00:00.000Z' },
})

export type Asked = CardRequest & {
  readonly id: string
  readonly baseVersionId: string
  readonly confirmed: boolean
}
type Later<T> = ApiResult<T> | Promise<ApiResult<T>>
export interface World {
  readonly run: CardRun
  readonly asked: Asked[]
  readonly reverted: { readonly id: string; readonly patchId: string }[]
  /** What comes next, in turn; then the usual answer. */
  readonly designs: Later<CardDesign>[]
  readonly answers: Later<ArrangedCard>[]
  readonly reverts: Later<AppliedCard>[]
  /** What the server has: the usual answer. */
  readonly server: { design: CardDesign }
  readonly counts: { reads: number; changes: number; others: number }
}

export function world(design: CardDesign = DESIGN): World {
  const [asked, reverted]: [Asked[], World['reverted']] = [[], []]
  const [designs, answers, reverts]: [World['designs'], World['answers'], World['reverts']] = [
    ...([[], [], []] as [[], [], []]),
  ]
  const server = { design }
  const counts = { reads: 0, changes: 0, others: 0 }
  const run = createCardRun({
    read: () => {
      counts.reads += 1
      return Promise.resolve(designs.shift() ?? yes(server.design))
    },
    arrange: (one) => {
      asked.push(one)
      const usual = one.confirmed
        ? yes({ result: 'applied' as const, change: applied(one.id) })
        : effect()
      return Promise.resolve(answers.shift() ?? usual)
    },
    revert: (one) => {
      reverted.push(one)
      return Promise.resolve(reverts.shift() ?? yes(applied(one.id)))
    },
    onChanged: () => {
      counts.changes += 1
    },
    onOtherPerson: () => {
      counts.others += 1
    },
  })
  return { run, asked, reverted, designs, answers, reverts, server, counts }
}

/** Long enough for every wait and for asking once more. */
export const LONG = 60_000
export const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

export async function opened(given: World = world()): Promise<World> {
  given.run.open()
  await settle()
  return given
}
/** Load and speed in a new box "Ölçüler" of the first tab. */
export function arrangeSome({ run }: World): void {
  run.choose(['load', 'speed'], true)
  run.where()
  run.nameNew('general')
  run.write({ boxName: ' Ölçüler ' })
  run.make()
}
/** As far as the summary of that. */
export async function summed(given?: World): Promise<World> {
  const one = await opened(given)
  arrangeSome(one)
  one.run.next()
  await settle()
  return one
}
