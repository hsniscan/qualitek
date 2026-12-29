/**
 * How the card of a record type is arranged for everybody (decision 0032, 7c; port of tools/card_layouts.py):
 * `card_layout` of a record type. The schema gives the shape. What it cannot say is checked here: which boxes always
 * stand where, that an id is used once, and how much there can be on a whole card. Whether the type has what is named is
 * not asked, as with `layout` of a table: the name of a column that is taken away stays, and is its place again when it
 * comes back.
 */
import type { CardBox, CardLayout } from '../generated/definition-types.ts'
import { entries, get } from '../json/value.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

const FIRST_TAB = 'general'
/** What is named nowhere stands in one of the two. */
const OPEN_BOXES = ['rest', 'custom']
/** More than one who arranges the card may write: what they cannot see is kept beside it. */
const MOST_BOXES = 200
const MOST_NAMES = 800

function idProblems(boxes: readonly CardBox[]): readonly string[] {
  const byId = Map.groupBy(boxes, ({ id }) => id)
  return [...byId]
    .filter(([, same]) => same.length > 1)
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
    .map(([id, same]) => `box id '${id}' is used ${String(same.length)} times`)
}

function sizeProblems({ hidden }: CardLayout, boxes: readonly CardBox[]): readonly string[] {
  const names = boxes.reduce((sum, { fields }) => sum + fields.length, hidden.length)
  const tooMany = (count: number, what: string, most: number): readonly string[] =>
    count > most ? [`${String(count)} ${what}; a card has at most ${String(most)}`] : []
  return [...tooMany(boxes.length, 'boxes', MOST_BOXES), ...tooMany(names, 'names', MOST_NAMES)]
}

function problemsOf(layout: CardLayout): readonly (readonly [code: string, message: string])[] {
  const { tabs } = layout
  const boxes = tabs.flatMap((tab) => tab.boxes)
  const first = tabs.filter(({ id }) => id === FIRST_TAB)
  const inFirst = first.flatMap((tab) => tab.boxes.map(({ id }) => id))
  const named = [...first, ...boxes.filter(({ id }) => OPEN_BOXES.includes(id))]
  const isCustomOff = boxes.some(({ id, off }) => id === 'custom' && off !== undefined)
  return [
    ...(tabs[0]?.id === FIRST_TAB ? [] : [`the first tab has to be '${FIRST_TAB}'`]).map(
      (message) => ['card_layout_first_tab', message] as const,
    ),
    ...OPEN_BOXES.filter((name) => !inFirst.includes(name)).map(
      (name) => ['card_layout_no_box', `the tab '${FIRST_TAB}' has no box '${name}'`] as const,
    ),
    ...idProblems(boxes).map((message) => ['card_layout_box_twice', message] as const),
    ...named
      .filter(({ label }) => label !== undefined)
      .map(({ id }) => {
        const message = `'${id}' cannot have a label: the page says its name`
        return ['card_layout_label', message] as const
      }),
    ...(isCustomOff
      ? [
          [
            'card_layout_custom_off',
            "the box 'custom' cannot be off: a column that is added has to be seen",
          ] as const,
        ]
      : []),
    ...sizeProblems(layout, boxes).map((message) => ['card_layout_size', message] as const),
  ]
}

export function checkCardLayouts(v: State): void {
  for (const [rt, r] of entries(get(v.d, 'record_types'))) {
    // the schema has been asked before
    const layout = get(r, 'card_layout') as unknown as CardLayout | undefined
    if (layout === undefined) continue
    for (const [code, message] of problemsOf(layout))
      err(v, `record_types.${rt}.card_layout`, code, message)
  }
}
