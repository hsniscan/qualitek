/**
 * A type of 110 fields whose card was arranged for everybody (decision 0032, D13): the weld of the ready packages with
 * made-up fields beside its own. Those stand in a tab of three boxes and under "rest", ten are hidden and a box is closed.
 */
import type { CardLayout, JsonObject } from '../../libs/definition/src/index.ts'
import { compileAccess, compileRecords, readyLayout } from '../../libs/engine/src/index.ts'
import type { CompiledAccess, CompiledRecords } from '../../libs/engine/src/index.ts'
import { definition } from './world.ts'

export const FIELDS = 110

type Parts = Readonly<Record<string, object>>
const weldOf = (from: JsonObject): Parts => (from['record_types'] as unknown as { readonly weld: Parts }).weld
/** In turn. */
const KINDS = [
  { type: 'text' },
  { type: 'number', unit: 'mm', decimals: 1 },
  { type: 'date' },
  { type: 'boolean' },
] as const
const VALUES = ['Deneme', 12.5, '2026-12-01', true] as const
const own = Object.keys(weldOf(definition)['fields'] ?? {}).length
const extras = Array.from({ length: FIELDS - own }, (_, n) => `made_up_${String(n + 1).padStart(3, '0')}`)

/** The type `weld` as it is written in a definition or a package, with made-up fields until it has 110 of them. */
export const widened = <T extends object>(weld: T): T => ({
  ...weld,
  fields: {
    ...(weld as { readonly fields: object }).fields,
    ...Object.fromEntries(
      extras.map((name, n) => {
        const words = `Deneme alanı ${String(n + 1)}`
        return [name, { ...KINDS[n % KINDS.length], label: { tr: words, en: words } }]
      }),
    ),
  },
})
export const EXTRA_VALUES = Object.fromEntries(extras.map((name, n) => [name, VALUES[n % VALUES.length]]))

const withWeld = (weld: object): JsonObject =>
  ({ ...definition, record_types: { ...(definition['record_types'] as object), weld } }) as unknown as JsonObject

function arranged(): { readonly compiled: CompiledAccess; readonly models: CompiledRecords } {
  const weld = widened(weldOf(definition))
  const ready = readyLayout(compileAccess(withWeld(weld)), 'weld')
  if (ready === null) throw new Error('weld: no layout')
  const [hidden, first, second, third] = [0, 10, 25, 40].map((from, n) => extras.slice(from, n === 0 ? 10 : from + 15))
  const box = (n: number, fields: readonly string[] = [], off = false): object => ({
    ...{ id: `box_${String(900 + n).padStart(12, '0')}`, label: { tr: `Başlık ${String(n)}`, en: `Heading ${String(n)}` } },
    ...{ fields, ...(off ? { off: true } : {}) },
  })
  const layout = {
    tabs: [
      ...ready.tabs,
      { id: 'tab_000000000900', label: { tr: 'Deneme', en: 'Trial' }, boxes: [box(1, first), box(2, second), box(3, third, true)] },
    ],
    hidden: [...ready.hidden, ...(hidden ?? [])],
  } as unknown as CardLayout
  const whole = withWeld({ ...weld, card_layout: layout })
  return { compiled: compileAccess(whole), models: compileRecords(whole) }
}
export const ARRANGED = arranged()
