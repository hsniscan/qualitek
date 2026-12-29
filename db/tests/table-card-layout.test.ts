// What 0036_card_layout.sql promises even if the server is wrong (decision 0032, "7c'nin tarifi", Adım A2;
// D7): that two definitions differ by how the card of one record type is arranged for everybody and by
// nothing else, and that only the last change is taken back, all of it. What 0031 to 0035 promise is asked
// in the tests of those, of the same function. Every value is made up (rule 9).
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { User } from './helpers/accounts.ts'
import { AWAY, WHOLE } from './helpers/archive-change.ts'
import { install } from './helpers/install.ts'
import { newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, memberOf, plainRole } from './helpers/people.ts'
import { activate, currentDefinition, writeUndo } from './helpers/role-change.ts'
import type { ChangeForm, ChangeRows } from './helpers/role-change.ts'
import {
  CARD,
  CARD_HELPERS,
  TABLE,
  TYPE,
  activateTable,
  currentDocument,
  tableFlow,
  withCard,
  withField,
  withLabel,
  withLayout,
  withTable,
  writeColumn,
} from './helpers/table-change.ts'
import type { Document, TableChanged } from './helpers/table-change.ts'
import { createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})
afterAll(() => teardown([app, owner], db))

type Part = Readonly<Record<string, unknown>>
const OTHER = 'other_record'
const NAME = { tr: 'Ölçü', en: 'Size' }
const REST: Part = { id: 'rest', fields: [] }
const CUSTOM: Part = { id: 'custom', fields: [] }

const hex = (i: number): string => i.toString(16).padStart(12, '0')
const box = (i: number, over: Part = {}): Part => ({ id: `box_${hex(i)}`, fields: [], ...over })
const tab = (i: number, ...boxes: readonly unknown[]): Part => ({ id: `tab_${hex(i)}`, boxes })
const general = (...boxes: readonly unknown[]): Part => ({
  id: 'general',
  boxes: [...boxes, REST, CUSTOM],
})
const card = (tabs: unknown, hidden: unknown = []): Part => ({ tabs, hidden })

const START = withTable({ ...ROLES, inspector: plainRole({ party_kind: 'main_contractor' }) })
const ARRANGED = withCard(START)
/** Arranged once more: a tab with a name of its own, 'rest' off and another place for 'custom'. */
const AGAIN = withCard(
  START,
  card([
    { id: 'general', boxes: [CUSTOM, { ...REST, off: true }, box(1, { fields: ['area'] })] },
    { ...tab(1, box(2, { fields: ['group:places'] }), box(3, { label: NAME })), label: NAME },
  ]),
)

async function firm(document: Document = START): Promise<Firm> {
  const at = await newFirm(app)
  await install(app, at.boss, at, document)
  return at
}
const change = (at: Firm, document: unknown, by: User = at.boss): Promise<TableChanged> =>
  tableFlow(app, by, at, (c) => writeColumn(c, by, at, { document: document as Document }))
const takeBack = (at: Firm, rows: ChangeRows, form: ChangeForm = {}): Promise<TableChanged> =>
  tableFlow(app, at.boss, at, (c) => writeUndo(c, at.boss, at, rows, { aboutTable: true, ...form }))
const documentOf = (at: Firm): Promise<Document> => currentDocument(owner, at.projectId)

const arrangedIn = async (before: unknown, after: unknown): Promise<unknown> => {
  const { rows } = await owner.query('select * from app_card_arranged($1, $2)', [
    JSON.stringify(before),
    JSON.stringify(after),
  ])
  return rows
}
const FOUND = [{ type: TYPE }]

describe('a card that is arranged goes in force and is taken back', () => {
  it('the first arrangement and a second; what was before comes back letter by letter', async () => {
    const at = await firm()
    const first = await change(at, ARRANGED)
    expect(first.outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(ARRANGED)
    const second = await change(at, AGAIN)
    expect(second.outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(AGAIN)
    expect((await takeBack(at, second.rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(ARRANGED)
  })

  it('the first one goes back to a type without any; what that brought back is no change', async () => {
    const at = await firm()
    const { rows } = await change(at, ARRANGED)
    const back = await takeBack(at, rows)
    expect(back.outcome).toBe('activated')
    expect(await currentDefinition(owner, at.projectId)).toBe(back.rows.versionId)
    expect(await documentOf(at)).toEqual(START)
    expect((await takeBack(at, back.rows)).outcome).toBe('invalid_patch')
  })

  it('by a manager, and not by whoever may not change the roles', async () => {
    const at = await firm()
    const lead = await memberOf(app, owner, at, { roles: ['lead'] })
    const answer = await inSession(app, at, async () => {
      const { patchId } = await writeColumn(app, lead, at, { document: ARRANGED })
      return activateTable(app, lead.token, at.projectId, patchId)
    })
    expect(answer).toBe('forbidden')
    const manager = await memberOf(app, owner, at, { roles: ['boss'] })
    expect((await change(at, ARRANGED, manager)).outcome).toBe('activated')
  })

  it('nor the way of the roles, there or back', async () => {
    const at = await firm()
    const { rows } = await change(at, ARRANGED)
    const answers = await inSession(app, at, async () => {
      const { token } = at.boss
      const next = await writeColumn(app, at.boss, at, { document: AGAIN })
      const undo = await writeUndo(app, at.boss, at, rows, { aboutTable: true })
      return [
        (await activate(app, token, at.projectId, next.patchId)).outcome,
        (await activate(app, token, at.projectId, undo.patchId)).outcome,
      ]
    })
    expect(answers).toEqual(['invalid_patch', 'invalid_patch'])
  })

  it.each([
    ['a column that is added', ARRANGED, withField(ARRANGED)],
    ['the name of a column', ARRANGED, withLabel(ARRANGED)],
    ['the arrangement of a table', ARRANGED, withLayout(ARRANGED)],
    [
      'the card of another type',
      ARRANGED,
      withCard(ARRANGED, AGAIN.record_types[TYPE]?.['card_layout'], OTHER),
    ],
  ])('beside the other changes of a table: %s', async (_name, before, after) => {
    const at = await firm(before)
    const { outcome, rows } = await change(at, after)
    expect(outcome).toBe('activated')
    expect((await takeBack(at, rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(before)
  })

  /** D3: its name stays in the arrangement, which holds nothing in the table. */
  it('a column that stands on the card goes into the archive and comes back', async () => {
    const holding = card([general(box(1, { label: NAME, fields: ['area', 'number'] }))], ['note'])
    const whole = withCard(WHOLE as unknown as Document, holding)
    const away = withCard(AWAY as unknown as Document, holding)
    const at = await firm(whole)
    const taken = await change(at, away)
    expect(taken.outcome).toBe('activated')
    expect((await takeBack(at, taken.rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(whole)
  })
})

const inType =
  (over: Part, id = TYPE) =>
  (d: Document): unknown => ({
    ...d,
    record_types: { ...d.record_types, [id]: { ...d.record_types[id], ...over } },
  })
const made = (layout: unknown) => (): unknown => withCard(START, layout)
/** The arrangement with something else as the names of a box, and as the hidden ones. */
const names = (what: string, list: unknown): Readonly<Record<string, () => unknown>> => ({
  [`${what} in a box`]: made(card([general(box(1, { fields: list }))])),
  [`${what} among the hidden ones`]: made(card([general()], list)),
})
const labels = (what: string, label: unknown): Readonly<Record<string, () => unknown>> => ({
  [`a box with ${what}`]: made(card([general(box(1, { label }))])),
  [`a tab with ${what}`]: made(card([general(), { ...tab(1, box(1)), label }])),
})
const many = (count: number, of: (i: number) => unknown): readonly unknown[] =>
  Array.from({ length: count }, (_v, i) => of(i))

/** Beside the arrangement one thing more. */
const MORE: Readonly<Record<string, (d: Document) => unknown>> = {
  'the fields of the type': inType({ fields: { number: { type: 'text' } } }),
  'a field of the type that is another one': (d) =>
    inType({ fields: { ...d.record_types[TYPE]?.fields, note: { type: 'number' } } })(d),
  'the archive of the type': inType({ archived_fields: {} }),
  'the groups of the type': inType({ field_groups: {} }),
  'the module of the type': inType({ module: 'other' }),
  'the fields of another type': inType({ fields: {} }, OTHER),
  'the card of another type': (d) => withCard(d, card([general()]), OTHER),
  'a type more': inType({ module: 'sample', fields: {} }, 'new_record'),
  'a type less': (d) => ({ ...d, record_types: { [TYPE]: d.record_types[TYPE] } }),
  'a column more': withField,
  'the name of a field': (d) => withLabel(d),
  'the arrangement of a table': (d) => withLayout(d),
  'the columns of a table': (d) => ({
    ...d,
    views: { ...d.views, [TABLE]: { ...d.views[TABLE], columns: ['number'] } },
  }),
  'a view less': (d) => ({ ...d, views: {} }),
  'a right of a role': (d) => ({ ...d, roles: { ...d.roles, inspector: plainRole() } }),
  'who approves an import': (d) => ({ ...d, imports: {} }),
  'the languages of the project': (d) => ({ ...d, project: { languages: ['tr'] } }),
  'a part that was not there': (d) => ({ ...d, metrics: {} }),
}

/** The arrangement alone, in another form. */
const FORMS: Readonly<Record<string, () => unknown>> = {
  'no arrangement': () => START,
  'one that is null': made(null),
  'one that is a list': made([]),
  'an empty one': made({}),
  'something more in it': made({ ...CARD, id: 'x' }),
  'no tabs': made({ hidden: [] }),
  'no hidden ones': made({ tabs: [general()] }),
  'tabs that are null': made(card(null)),
  'tabs that are an object': made(card({ general: general() })),
  'not one tab': made(card([])),
  'a tab that is null': made(card([general(), null])),
  'a tab that is a text': made(card([general(), 'tab'])),
  'something more in a tab': made(card([general(), { ...tab(1, box(1)), off: true }])),

  'no general': made(card([tab(1, REST, CUSTOM)])),
  'general as the second tab': made(card([tab(1, box(1)), general()])),
  'general twice': made(card([general(), { id: 'general', boxes: [] }])),
  'a tab without an id': made(card([general(), { boxes: [box(1)] }])),
  'a tab with an id that is a number': made(card([general(), { id: 7, boxes: [] }])),
  'a tab with the id of a box': made(card([general(), { id: `box_${hex(1)}`, boxes: [] }])),
  'a tab with a short id': made(card([general(), { id: 'tab_1', boxes: [] }])),
  'a tab with a line break in its id': made(
    card([general(), { id: `tab_${hex(1)}\n`, boxes: [] }]),
  ),
  'the id of a tab twice': made(card([general(), tab(1, box(1)), tab(1, box(2))])),
  'a tab without boxes': made(card([general(), { id: `tab_${hex(1)}` }])),
  'a tab with boxes that are null': made(card([general(), { id: `tab_${hex(1)}`, boxes: null }])),
  'a name for general': made(card([{ ...general(), label: NAME }])),

  'no rest': made(card([{ id: 'general', boxes: [CUSTOM] }])),
  'no custom': made(card([{ id: 'general', boxes: [REST] }])),
  'rest twice in general': made(card([general(REST)])),
  'custom twice in general': made(card([general(CUSTOM)])),
  'rest in another tab': made(card([{ id: 'general', boxes: [CUSTOM] }, tab(1, REST)])),
  'custom in another tab': made(card([{ id: 'general', boxes: [REST] }, tab(1, CUSTOM)])),
  'rest there and in another tab': made(card([general(), tab(1, REST)])),
  'custom that is off': made(card([{ id: 'general', boxes: [REST, { ...CUSTOM, off: true }] }])),
  'a name for rest': made(card([{ id: 'general', boxes: [{ ...REST, label: NAME }, CUSTOM] }])),
  'a name for custom': made(card([{ id: 'general', boxes: [REST, { ...CUSTOM, label: NAME }] }])),

  'a box that is null': made(card([general(null)])),
  'a box that is a list': made(card([general([])])),
  'something more in a box': made(card([general(box(1, { note: 'x' }))])),
  'a box without an id': made(card([general({ fields: [] })])),
  'a box with an id that is null': made(card([general({ id: null, fields: [] })])),
  'a box with an id in capitals': made(card([general({ id: 'box_3F9A0C71BE24', fields: [] })])),
  'a box with an id nobody knows': made(card([general({ id: 'links', fields: [] })])),
  'the id of a box twice in a tab': made(card([general(box(1), box(1))])),
  'the id of a box in two tabs': made(card([general(box(1)), tab(1, box(1))])),
  'the parents twice': made(
    card([general({ id: 'parents', fields: [] }), tab(1, { id: 'parents', fields: [] })]),
  ),
  'a box that is off with false': made(card([general(box(1, { off: false }))])),
  'a box that is off with null': made(card([general(box(1, { off: null }))])),
  'a box that is off with a text': made(card([general(box(1, { off: 'true' }))])),

  ...labels('a name that is null', null),
  ...labels('a name that is a text', 'Size'),
  ...labels('an empty name', {}),
  ...labels('a name in one language of two', { tr: 'Ölçü' }),
  ...labels('a name without a letter', { tr: 'Ölçü', en: '' }),
  ...labels('a number for a name', { tr: 'Ölçü', en: 7 }),
  ...labels('a name in no language', { ...NAME, english: 'Size' }),

  'a box without fields': made(card([general({ id: `box_${hex(1)}` })])),
  ...names('null', null),
  ...names('a text', 'area'),
  ...names('an object', { area: 1 }),
  ...names('a name twice', ['area', 'number', 'area']),
  ...names('a number', ['area', 7]),
  ...names('null as a name', [null]),
  ...names('a list as a name', [['area']]),
  ...names('an empty name', ['']),
  ...names('a name in capitals', ['Area']),
  ...names('a name with a line break', ['area\n']),
  ...names('a group without a name', ['group:']),
  ...names('a group in a group', ['group:places:one:two']),

  '121 tabs': made(card([general(), ...many(120, (i) => tab(i))])),
  '401 boxes in one tab': made(card([general(...many(399, (i) => box(i)))])),
  '401 boxes in two': made(
    card([general(...many(200, (i) => box(i))), tab(1, ...many(199, (i) => box(i + 200)))]),
  ),
  ...names(
    '1601 names',
    many(1601, (i) => `name_${String(i)}`),
  ),
  '1601 names in all': made(
    card(
      [general(...many(2, (n) => box(n, { fields: many(600, (i) => `name_${String(i)}`) })))],
      many(401, (i) => `name_${String(i)}`),
    ),
  ),
}

describe('two definitions that differ by the card of one type and nothing else', () => {
  it('for the first time and another time, of either type', async () => {
    expect(await arrangedIn(START, ARRANGED)).toEqual(FOUND)
    expect(await arrangedIn(ARRANGED, AGAIN)).toEqual(FOUND)
    expect(await arrangedIn(START, withCard(START, card([general()])))).toEqual(FOUND)
    expect(await arrangedIn(ARRANGED, withCard(ARRANGED, CARD, OTHER))).toEqual([{ type: OTHER }])
  })

  it('with every kind of name, and the parents where they were put', async () => {
    const every = ['note', 'iso.revision', 'group:sides', 'group:sides:side_1', 'welders[0].name']
    const parents = { id: 'parents', label: NAME, off: true, fields: ['iso', '{method}.report_no'] }
    const layout = card([general(box(1, { fields: every })), tab(1, parents)], ['weld.iso'])
    expect(await arrangedIn(START, withCard(START, layout))).toEqual(FOUND)
  })

  /** What a package gave is written as it is: longer than a person may write, in one language more. */
  it('with a name of 200 letters, and one in a language the project has not', async () => {
    const label = { tr: 'ö'.repeat(200), en: 'o'.repeat(200), de: 'Größe' }
    const layout = card([general(box(1, { label })), { ...tab(1, box(2)), label }])
    expect(await arrangedIn(START, withCard(START, layout))).toEqual(FOUND)
  })

  it('with as much on the card as it takes, more than the schema does', async () => {
    const tabs = many(119, (i) => tab(i, box(i)))
    const boxes = many(279, (i) =>
      box(i + 119, { fields: [`one_${String(i)}`, `two_${String(i)}`] }),
    )
    const hidden = many(1600 - 2 * 279, (i) => `name_${String(i)}`)
    const layout = card([general(...boxes), ...tabs], hidden)
    expect(await arrangedIn(START, withCard(START, layout))).toEqual(FOUND)
  })

  it.each(Object.entries(MORE))('not with %s beside it', async (_name, more) => {
    expect(await arrangedIn(START, more(ARRANGED))).toEqual([])
    // nor when every other type has a card already
    const before = withCard(START, CARD, OTHER)
    expect(await arrangedIn(before, more(withCard(before)))).toEqual([])
  })

  it.each(Object.entries(FORMS))('nor %s', async (_name, form) => {
    expect(await arrangedIn(START, form())).toEqual([])
    expect(await arrangedIn(ARRANGED, form())).toEqual([])
  })

  it('nor by the arrangement being gone, nor nothing at all, nor what is no definition', async () => {
    expect(await arrangedIn(ARRANGED, START)).toEqual([])
    expect(await arrangedIn(START, START)).toEqual([])
    expect(await arrangedIn(ARRANGED, ARRANGED)).toEqual([])
    const nothings = [{}, [], null, 'x', 7, { record_types: [] }, { record_types: null }]
    for (const nothing of nothings) {
      expect(await arrangedIn(START, nothing)).toEqual([])
      expect(await arrangedIn(nothing, ARRANGED)).toEqual([])
      expect(await arrangedIn(nothing, nothing)).toEqual([])
    }
    for (const type of [null, [], 'x']) {
      const bare = { ...START, record_types: { ...START.record_types, [TYPE]: type } }
      expect(await arrangedIn(bare, ARRANGED)).toEqual([])
      expect(await arrangedIn(ARRANGED, bare)).toEqual([])
    }
    const { rows } = await owner.query('select * from app_card_arranged(null, null)')
    expect(rows).toEqual([])
  })

  it('nor with a name when the project says no languages', async () => {
    for (const project of [{}, { languages: null }, { languages: 'tr' }]) {
      const before = { ...START, project }
      expect(await arrangedIn(before, withCard(before))).toEqual([])
    }
  })

  it.each([
    'a field of the type that is another one',
    'the fields of another type',
    'the card of another type',
    'a right of a role',
    'the columns of a table',
    'the arrangement of a table',
    'a column more',
  ])('and the activation asks it: %s', async (name) => {
    const at = await firm()
    expect((await change(at, MORE[name]?.(ARRANGED))).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(START)
  })

  it.each(['no arrangement', 'no rest', 'custom that is off', 'the id of a box in two tabs'])(
    'and of the form: %s',
    async (name) => {
      const at = await firm(ARRANGED)
      expect((await change(at, FORMS[name]?.())).outcome).toBe('invalid_patch')
      expect(await documentOf(at)).toEqual(ARRANGED)
    },
  )
})

describe('what is taken back is the last change, and all of it', () => {
  it('nothing but the definition of before comes out', async () => {
    const at = await firm(ARRANGED)
    const { rows } = await change(at, AGAIN)
    // each differs from the current one by a card alone, or by one and something more
    const others = [START, withCard(START, card([general()])), withLabel(ARRANGED)]
    for (const document of others)
      expect((await takeBack(at, rows, { document })).outcome, JSON.stringify(document)).toBe(
        'invalid_patch',
      )
    expect(await documentOf(at)).toEqual(AGAIN)
    expect((await takeBack(at, rows)).outcome).toBe('activated')
  })

  it.each([
    ['the name of a column', withLabel(ARRANGED)],
    ['the card of another type', withCard(ARRANGED, CARD, OTHER)],
    ['the same card', AGAIN],
  ])('not one that is followed by another: %s', async (_name, next) => {
    const at = await firm()
    const first = await change(at, ARRANGED)
    expect((await change(at, next)).outcome).toBe('activated')
    expect((await takeBack(at, first.rows)).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(next)
  })
})

describe('the routines in the catalog', () => {
  it('nobody but the owner runs those of this step; the activation is as it was', async () => {
    const { rows } = await owner.query(
      `select proname as name, pg_get_function_identity_arguments(oid) as args, prosecdef as definer,
              proconfig as config, provolatile as volatility,
              has_function_privilege($2, oid, 'EXECUTE') as app,
              has_function_privilege('public', oid, 'EXECUTE') as pub
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [[...Object.keys(CARD_HELPERS), 'app_definition_activate_table'], db.settings.app.user],
    )
    const config = ['search_path=""']
    expect(rows).toEqual([
      ...Object.entries(CARD_HELPERS).map(([name, args]) => ({
        ...{ name, args, definer: false, config, volatility: 'i', app: false, pub: false },
      })),
      {
        ...{ name: 'app_definition_activate_table', definer: true, config, volatility: 'v' },
        ...{
          args: 'p_token_hash bytea, p_project_id uuid, p_patch_id uuid',
          app: true,
          pub: false,
        },
      },
    ])
  })
})
