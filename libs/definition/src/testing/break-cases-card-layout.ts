/**
 * Break cases of `card_layout` of a record type: how a card is arranged for everybody (decision 0032, 7c;
 * tools/break_card_layout.py, tools/card_layouts.py).
 */
import { at, e } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'

const LABEL = { tr: 'Yeri', en: 'Location' }
const ON_TYPE = 'record_types/weld/card_layout'
const RECORD_TYPE = 'record_types.weld.card_layout'

const twelve = (n: number): string => n.toString(16).padStart(12, '0')
const many = <T>(count: number, make: (n: number) => T): T[] =>
  Array.from({ length: count }, (_one, n) => make(n))
const box = (n: number, fields: readonly string[] = [], more: Obj = {}): Obj => ({
  ...{ id: `box_${twelve(n)}`, fields: [...fields], ...more },
})
const openBox = (id: string, more: Obj = {}): Obj => ({ id, fields: [], ...more })
const generalOf = (boxes: readonly Obj[], more: Obj = {}): Obj => ({
  ...{ id: 'general', boxes: [...boxes], ...more },
})
const general = (...boxes: Obj[]): Obj => generalOf([...boxes, openBox('rest'), openBox('custom')])
const tab = (n: number, boxes: readonly Obj[] = [], more: Obj = {}): Obj => ({
  ...{ id: `tab_${twelve(n)}`, boxes: [...boxes], ...more },
})
function lay(d: Obj, tabs: readonly Obj[], hidden: readonly string[] = [], type = 'weld'): void {
  at(d, `record_types.${type}`)['card_layout'] = { tabs: [...tabs], hidden: [...hidden] }
}
const names = many(801, (n) => `field_${String(n)}`)

interface Told {
  readonly id: string
  readonly description: string
  readonly tabs: readonly Obj[]
  readonly hidden?: readonly string[]
}
/** `where` is under the layout. */
const bySchema = (
  { id, description, tabs, hidden }: Told,
  [code, where, message]: readonly [code: string, where: string, message: string],
): DefinitionCase => ({
  ...{ id, description },
  apply: (d) => {
    lay(d, tabs, hidden)
  },
  expect: e(`schema.${code}`, `${ON_TYPE}${where}`, `${ON_TYPE}${where}: ${message}`),
})
const byCheck = (
  { id, description, tabs, hidden }: Told,
  [code, message, where = '']: readonly [code: string, message: string, where?: string],
): DefinitionCase => ({
  ...{ id, description },
  apply: (d) => {
    lay(d, tabs, hidden)
  },
  expect: e(code, `${RECORD_TYPE}${where}`, `${RECORD_TYPE}${where}: ${message}`),
})

export const CARD_LAYOUT_CASES: readonly DefinitionCase[] = [
  {
    id: 'cl1_card_without_hidden',
    description: 'the card does not say what is hidden',
    apply: (d) => {
      at(d, 'record_types.weld')['card_layout'] = { tabs: [general()] }
    },
    expect: e('schema.required', ON_TYPE, `${ON_TYPE}: 'hidden' is a required property`),
  },
  bySchema(
    {
      ...{ id: 'cl2_card_tab_id', description: 'a tab has an id the program does not give' },
      tabs: [general(), { id: 'ndt', boxes: [] }],
    },
    ['pattern', '/tabs/1/id', "'ndt' does not match"],
  ),
  bySchema(
    {
      ...{ id: 'cl3_card_box_id', description: 'a box has an id the program does not give' },
      tabs: [general({ id: 'box_1', fields: [] })],
    },
    ['pattern', '/tabs/0/boxes/0/id', "'box_1' does not match"],
  ),
  bySchema(
    {
      ...{ id: 'cl4_card_off_false', description: 'a box says that it is not closed' },
      tabs: [general(box(1, [], { off: false }))],
    },
    ['const', '/tabs/0/boxes/0/off', 'True was expected'],
  ),
  bySchema(
    {
      ...{ id: 'cl5_card_name_twice', description: 'a field stands twice in a box' },
      tabs: [general(box(1, ['iso', 'noi_no', 'iso']))],
    },
    [
      ...(['uniqueItems', '/tabs/0/boxes/0/fields'] as const),
      "['iso', 'noi_no', 'iso'] has non-unique elements",
    ],
  ),
  bySchema(
    {
      id: 'cl6_card_place',
      description: 'a place is written with two digits: it would have two names',
      tabs: [general()],
      hidden: ['welders[00]'],
    },
    ['pattern', '/hidden/0', "'welders[00]' does not match"],
  ),
  {
    id: 'cl7_card_language',
    description: 'the name of a box is not there in every language',
    apply: (d) => {
      lay(d, [general(box(1, ['iso'], { label: { tr: 'Yeri' } }))])
    },
    expect: e(
      'label_missing_language',
      `$.${RECORD_TYPE}.tabs[0].boxes[0].label`,
      `$.${RECORD_TYPE}.tabs[0].boxes[0].label: missing label language(s) ['en']`,
    ),
  },
  byCheck(
    {
      ...{ id: 'cl8_card_first_tab', description: 'another tab stands before the first one' },
      tabs: [tab(1, [box(1, ['iso'])]), general()],
    },
    ['card_layout_first_tab', "the first tab has to be 'general'"],
  ),
  byCheck({ id: 'cl9_card_no_tab', description: 'a card has no tab', tabs: [] }, [
    ...(['card_layout_first_tab', "the first tab has to be 'general'"] as const),
  ]),
  byCheck(
    {
      ...{ id: 'cl10_card_no_rest', description: 'nothing says where the other fields stand' },
      tabs: [generalOf([openBox('custom')])],
    },
    ['card_layout_no_box', "the tab 'general' has no box 'rest'"],
  ),
  byCheck(
    {
      id: 'cl11_card_custom_elsewhere',
      description: 'the added fields stand in another tab',
      tabs: [generalOf([openBox('rest')]), tab(1, [openBox('custom')])],
    },
    ['card_layout_no_box', "the tab 'general' has no box 'custom'"],
  ),
  byCheck(
    {
      ...{ id: 'cl12_card_box_twice', description: 'two tabs have a box of the same id' },
      tabs: [general(box(1, ['iso'])), tab(1, [box(1, ['noi_no'])])],
    },
    ['card_layout_box_twice', "box id 'box_000000000001' is used 2 times"],
  ),
  byCheck(
    {
      ...{ id: 'cl13_card_tab_twice', description: 'two tabs have the same id' },
      tabs: [general(), tab(1, [box(1)]), tab(1, [box(2)])],
    },
    ['duplicate_id', "duplicate id(s) ['tab_000000000001']", '.tabs'],
  ),
  byCheck(
    {
      id: 'cl14_card_custom_off',
      description: 'a column that is added would be seen by nobody',
      tabs: [generalOf([openBox('rest'), openBox('custom', { off: true })])],
    },
    ['card_layout_custom_off', "the box 'custom' cannot be off"],
  ),
  byCheck(
    {
      ...{ id: 'cl15_card_rest_label', description: 'the box of the other fields is renamed' },
      tabs: [generalOf([openBox('rest', { label: LABEL }), openBox('custom')])],
    },
    ['card_layout_label', "'rest' cannot have a label"],
  ),
  byCheck(
    {
      ...{ id: 'cl16_card_general_label', description: 'the first tab has another name' },
      tabs: [generalOf([openBox('rest'), openBox('custom')], { label: LABEL })],
    },
    ['card_layout_label', "'general' cannot have a label"],
  ),
  byCheck(
    {
      ...{ id: 'cl17_card_too_many_boxes', description: 'the tabs have 201 boxes together' },
      tabs: [
        general(...many(120, (n) => box(n))),
        tab(
          1,
          many(79, (n) => box(120 + n)),
        ),
      ],
    },
    ['card_layout_size', '201 boxes; a card has at most 200'],
  ),
  byCheck(
    {
      id: 'cl18_card_too_many_names',
      description: 'the boxes and what is hidden have 801 names together',
      tabs: [general(box(1, names.slice(0, 400)), box(2, names.slice(400, 800)))],
      hidden: names.slice(800),
    },
    ['card_layout_size', '801 names; a card has at most 800'],
  ),
  bySchema(
    {
      ...{ id: 'cl19_card_too_many_tabs', description: 'a card has 61 tabs' },
      tabs: [general(), ...many(60, (n) => tab(n))],
    },
    ['maxItems', '/tabs', "[{'id': 'general', "],
  ),
]

/** Names the type does not have say nothing; and as much as there can be. */
export const okCardLayout = (d: Obj): void => {
  const where = box(1, ['iso', 'iso.revision', 'gone', 'gone.name'], { label: LABEL })
  const first = [
    { id: 'parents', label: LABEL, fields: ['wps'] },
    where,
    box(2, ['group:sides:side_1'], { off: true }),
    ...[box(3, ['group:gone']), box(6)],
  ]
  const tests = [box(4, ['group:ndt']), box(5, ['noi_no', 'side_1.heat_no'], { label: LABEL })]
  const hidden = ['welders', 'gone_too', 'ndt_request.welds']
  lay(d, [general(...first), tab(1, tests, { label: LABEL })], hidden)
  const boxes = many(198, (n) => box(n, names.slice(n * 4, n * 4 + 4)))
  const tabs = many(59, (n) => tab(n, boxes.slice(n * 4, n * 4 + 4)))
  const open = generalOf([openBox('rest', { off: true }), openBox('custom')])
  lay(d, [open, ...tabs], names.slice(792, 800), 'spool')
}
