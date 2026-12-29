// The card of a type arranged for everybody, over HTTP on a real database and the repository's own packages (decision
// 0032, "7c'nin tarifi", Adım A2; D6, D7, and D4 and D5 as far as the server goes). How it is worked out is asked in
// libs/engine/tests/cards/arrange-card*.test.ts, what the database itself promises in db/tests/table-card-layout.test.ts,
// what a company outside is told in outside.db.test.ts.
import { randomUUID } from 'node:crypto'
import { jsonEqual, type JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { createRateLimiter } from '../../packages/rate-limit.ts'
import { packagesDeps } from '../../packages/setup.ts'
import {
  boxOf,
  cardDesigner,
  hide,
  intoNewBox,
  take,
  type CardChange,
  type Design,
  type Draft,
} from '../../test-support/card-projects.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import {
  newMember,
  newParty,
  query,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import { changed, names, writtenRows } from '../../test-support/role-projects.ts'
import {
  ask,
  codeIn,
  crewOf,
  dataIn,
  designer,
  documentsOf,
  forceDefinition,
  LOG,
  newWeld,
  readyPlace,
  writer,
  type Answer,
  type Crew,
  type Who,
} from '../../test-support/table-projects.ts'
import { whileWaiting } from '../../test-support/waiting.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()
const catalog = packagesDeps(loadCatalog())
let app: Hono

type Planners = Crew & {
  /** Changes the roles and the cards; of a weld three things are closed to them. */
  readonly planner: Person
  /** Changes the roles, and reads no weld. */
  readonly clerk: Person
}
/** One project the refusals are asked of: nothing is changed in it. */
let still: Place
let crew: Planners

/** What is closed to the planner: two fields and a table, by their names and by what they are called. */
const CLOSED = ['noi_no', 'size_inch', 'sides']
const CLOSED_WORDS = /noi_no|NOI no|size_inch|Diameter|sides|heat_no|Heat no/u

const latest = async ({ projectId }: Place): Promise<JsonObject> =>
  (await documentsOf(harness().db, projectId)).at(-1) ?? {}
type Parts = Readonly<Record<string, Readonly<Record<string, unknown>>>>
const partsOf = (document: JsonObject, part: string): Parts => document[part] as unknown as Parts

async function plannersOf(place: Place): Promise<Planners> {
  const { db } = harness()
  const document = await latest(place)
  const roles = partsOf(document, 'roles')
  const manager = roles['project_manager'] ?? {}
  const records = Object.entries(manager['records'] as object).filter(([type]) => type !== 'weld')
  const more = {
    planner: { ...manager, label: names('Planner'), hidden_fields: { weld: CLOSED } },
    clerk: { ...manager, label: names('Clerk'), records: Object.fromEntries(records) },
  }
  await forceDefinition(db, place, {
    ...document,
    roles: { ...roles, ...more },
  })
  const staff = await newParty(place, 'main_contractor')
  const member = (role: string): Promise<Person> =>
    newMember(app, db, place, { roleKeys: [role], partyId: staff })
  return {
    ...(await crewOf(app, db, place)),
    ...{ planner: await member('planner'), clerk: await member('clerk') },
  }
}

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: catalog, logger: log.logger }).app
  still = await readyPlace(app)
  crew = await plannersOf(still)
})
afterAll(async () => {
  await h?.close()
})

const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
const applied = (answer: Answer): CardChange => (dataIn(answer) as { change: CardChange }).change
const fieldsIn = ([, body]: Answer): unknown =>
  (body['error'] as { details?: { fields?: unknown } }).details?.fields
const layoutIn = (document: JsonObject, type = 'weld'): unknown =>
  partsOf(document, 'record_types')[type]?.['card_layout']
const withoutLayout = (document: JsonObject): JsonObject => {
  const types = partsOf(document, 'record_types')
  const weld = Object.entries(types['weld'] ?? {}).filter(([key]) => key !== 'card_layout')
  return {
    ...document,
    record_types: { ...types, weld: Object.fromEntries(weld) },
  } as unknown as JsonObject
}
const archive = ({ projectId }: Place): Promise<unknown> =>
  asOwner(harness().db, [["update project set status = 'archived' where id = $1", [projectId]]])

/** An answer but for the stamp, which says that the definition is another one. */
const stampless = (answer: unknown): unknown =>
  JSON.parse(JSON.stringify(answer, (key, value: unknown) => (key === 'stamp' ? null : value)))
const cardOf = async (who: Who, { projectId }: Place, type = 'weld'): Promise<string> =>
  JSON.stringify(dataIn(await ask(app, who, projectId, `/cards/${type}`)))

/** Where a name stands: the first names beside it and whether it is closed; 'hidden'; null: nowhere. */
const placeOf = ({ tabs, hidden }: Design, name: string): unknown => {
  if (hidden.some((field) => field.name === name)) return 'hidden'
  for (const [n, { id, boxes }] of tabs.entries())
    for (const box of boxes)
      if (box.fields.some((field) => field.name === name))
        return { tab: n === 0 ? id : n, box: box.id, label: box.label, off: box.off === true }
  return null
}

describe('the card is arranged for everybody', () => {
  it('asked about first, then done; each finds it so, and the page can take it back', async () => {
    const place = await readyPlace(app)
    const { builder, sub } = await crewOf(app, harness().db, place)
    const own = cardDesigner(app, place, place)
    const start = await own.design()
    expect(Object.keys(start).toSorted()).toEqual([
      ...['baseVersionId', 'hidden', 'isOutdated', 'tabs', 'undo'],
    ])
    expect(start).toMatchObject({ isOutdated: false, hidden: [], undo: null })
    expect(start.tabs[0]).toMatchObject({ id: 'general', label: null })
    const untouched = await rowsOf(place)

    const sent = await own.arranging(
      (draft) => {
        hide(draft, 'noi_no', 'vt_report_no')
        intoNewBox(draft, 'Yeni', 'weld_type')
        boxOf(draft, 'group:sides').off = true
      },
      { confirmed: false },
    )
    const asked = await own.send(sent)
    expect(asked[0]).toBe(200)
    expect(dataIn(asked)).toMatchObject({
      result: 'effect',
      effect: {
        ...{ kind: 'arrange_card', label: { en: 'Weld' }, endsInstallUndo: true },
        boxes: {
          added: [{ label: { tr: 'Yeni', en: 'Yeni' }, tab: { id: 'general' } }],
          ...{ removed: [], renamed: [], moved: [], opened: [] },
          closed: [{ label: { en: 'Material' } }],
        },
        fields: {
          moved: [{ name: 'weld_type', from: { id: 'rest' }, to: { label: { en: 'Yeni' } } }],
          hidden: [{ name: 'noi_no' }, { name: 'vt_report_no' }],
          shown: [],
        },
        withoutColumn: [{ name: 'vt_report_no' }],
      },
    })
    // the summary and nothing of the plan: the patch and the definition name what somebody may not see
    expect(Object.keys(dataIn(asked)).toSorted()).toEqual(['effect', 'result'])
    expect(Object.keys(dataIn(asked)['effect'] as object).toSorted()).toEqual([
      ...['boxes', 'endsInstallUndo', 'fields', 'kind', 'label', 'tabs', 'withoutColumn'],
    ])
    expect(await rowsOf(place)).toBe(untouched)

    const answer = await own.send({ ...sent, confirmed: true })
    expect(answer[0]).toBe(201)
    const change = applied(answer)
    expect(Object.keys(dataIn(answer)).toSorted()).toEqual(['change', 'result'])
    expect(Object.keys(change).toSorted()).toEqual(['at', 'id', 'versionId'])
    expect(change.id).toBe(sent['id'])
    const [stored] = await query(
      harness().db,
      `select p.about_table, p.status, p.impact, v.source, o.kind
         from definition_patch p join definition_version v on v.id = p.result_version_id
         join operation o on o.source_ref = 'definition_patch:' || p.id where p.id = $1`,
      [change.id],
    )
    // what was asked for, and no number of anything
    const { tabs, hidden } = sent
    expect(stored).toEqual({
      ...{ about_table: true, status: 'applied', source: 'screen', kind: 'definition_change' },
      impact: { action: 'arrange_card', type: 'weld', asked: { tabs, hidden } },
    })

    for (const who of [place, builder, sub]) {
      const card = await cardOf(who, place)
      expect(card).toContain('"Yeni"')
      expect(card).not.toMatch(/"noi_no"|vt_report_no|side_1|heat_no/u)
    }
    const now = await own.design()
    expect(now).toMatchObject({ baseVersionId: change.versionId, isOutdated: false })
    expect(now.undo).toEqual({ patchId: change.id, at: change.at })
    expect(now.hidden.map(({ name }) => name)).toEqual(['noi_no', 'vt_report_no'])
    expect(placeOf(now, 'group:sides')).toMatchObject({ off: true, label: { en: 'Material' } })

    // the second one ends nothing any more; the ids are those of the first
    const next = await own.arranging(
      (draft) => {
        delete boxOf(draft, 'group:sides').off
      },
      { confirmed: false },
    )
    expect(dataIn(await own.send(next))).toMatchObject({
      effect: { endsInstallUndo: false, boxes: { opened: [{ label: { en: 'Material' } }] } },
    })
  })

  it('D4: only the card is another: the record, what may be done with it, the tables and writing stay', async () => {
    const place = await readyPlace(app)
    const { builder, sub, us } = await crewOf(app, harness().db, place)
    const write = writer(app, place, builder)
    const weld = await newWeld(write, us, { size_inch: 3, noi_no: 'N-1' })
    const own = cardDesigner(app, place, place)
    const paths: readonly (readonly [string, object?])[] = [
      [`/records/weld/${weld}`],
      [`/records/weld/${weld}/linked`],
      [`/records/weld/${weld}/history`],
      ['/records/weld/query', { view: LOG, columns: ['weld_no', 'size_inch', 'noi_no'] }],
      [`/views/${LOG}`],
      ['/views/fitup_submit_grid'],
      ['/cards/isometric'],
      ['/cards/welder'],
    ]
    const heard = async (): Promise<unknown> => {
      const all: Answer[] = []
      for (const who of [place, builder, sub])
        for (const [path, body] of paths) all.push(await ask(app, who, place.projectId, path, body))
      return stampless(all)
    }
    const before = await heard()
    await own.arrange((draft) => {
      hide(draft, 'noi_no')
      boxOf(draft, 'group:sides').off = true
      boxOf(draft, 'rest').off = true
    })
    expect(await heard()).toEqual(before)
    for (const who of [place, builder, sub])
      expect(await cardOf(who, place)).not.toMatch(/"noi_no"|side_1|size_inch/u)
    // what nobody finds on the card is written as before
    dataIn(await write.update('weld', weld, 1, { noi_no: 'N-2', size_inch: 4 }))
    expect(dataIn(await ask(app, builder, place.projectId, `/records/weld/${weld}`))).toMatchObject(
      { values: { noi_no: 'N-2', size_inch: 4 } },
    )
  })

  it('says to whom it is offered: who changes the roles, and in an archived project to nobody', async () => {
    const place = await readyPlace(app)
    const { builder, manager, sub, planner } = await plannersOf(place)
    const offered = async (who: Who): Promise<unknown> =>
      dataIn(await ask(app, who, place.projectId, '/cards/weld'))['design']
    for (const who of [place, manager, planner]) expect(await offered(who)).toBe(true)
    // the key itself is not there
    for (const who of [builder, sub]) expect(await cardOf(who, place)).not.toContain('"design"')
    await archive(place)
    expect(await cardOf(place, place)).not.toContain('"design"')
  })
})

describe('D7: it is taken back', () => {
  /** As the database keeps it. */
  const texts = async ({ projectId }: Place): Promise<readonly string[]> =>
    (
      await query<{ text: string }>(
        harness().db,
        'select document::text as text from definition_version where project_id = $1 order by version_no',
        [projectId],
      )
    ).map(({ text }) => text)

  it('letter by letter, the first one and one upon another; nothing else was another', async () => {
    const place = await readyPlace(app)
    const { us } = await crewOf(app, harness().db, place)
    await newWeld(writer(app, place, place), us)
    const own = cardDesigner(app, place, place)
    const records = (): Promise<unknown> =>
      query(harness().db, 'select * from record where project_id = $1 order by id', [
        place.projectId,
      ])
    const [none, was, wasRecords] = [await own.design(), await latest(place), await records()]
    const first = await own.arrange((draft) => {
      hide(draft, 'noi_no')
    })
    const now = await latest(place)
    expect(layoutIn(now)).toBeDefined()
    expect(jsonEqual(withoutLayout(now), was)).toBe(true)
    const one = await own.design()
    const second = await own.arrange((draft) => {
      intoNewBox(draft, 'Yeni', 'noi_no')
    })

    expect(codeIn(await own.revert(first.id))).toBe('409 not_latest')
    const undone = await own.revert(second.id)
    expect(undone[0]).toBe(201)
    expect(Object.keys(dataIn(undone)).toSorted()).toEqual(['change', 'result'])
    expect(Object.keys(applied(undone)).toSorted()).toEqual(['at', 'id', 'versionId'])
    const all = await texts(place)
    expect(all).toHaveLength(4)
    expect(all[3]).toBe(all[1])
    const { tabs, hidden, undo } = await own.design()
    // a change that was taken back is not brought back by taking that back
    expect({ tabs, hidden, undo }).toEqual({ tabs: one.tabs, hidden: one.hidden, undo: null })
    expect(codeIn(await own.revert(applied(undone).id))).toBe('409 not_latest')
    expect(await records()).toEqual(wasRecords)

    const place2 = await readyPlace(app)
    const other = cardDesigner(app, place2, place2)
    const { id } = await other.arrange((draft) => {
      hide(draft, 'noi_no')
    })
    expect(codeIn(await other.revert(id))).toBe('201')
    const [before, , after] = await texts(place2)
    expect(after).toBe(before)
    expect((await other.design()).tabs).toEqual(none.tabs)
  })

  it('not when anything of the definition was changed since: a role, a table, another card', async () => {
    const place = await readyPlace(app)
    const own = cardDesigner(app, place, place)
    const arrange = (): Promise<CardChange> =>
      own.arrange((draft) => {
        const isHidden = draft.hidden.includes('noi_no')
        if (isHidden) boxOf(draft, 'rest').fields = [...boxOf(draft, 'rest').fields, 'noi_no']
        if (isHidden) draft.hidden = []
        else hide(draft, 'noi_no')
      })
    const since: readonly (() => Promise<unknown>)[] = [
      () =>
        changed(place.page, place.projectId, {
          ...{ kind: 'rename', role: 'read_only', label: names('Guest') },
        }),
      () => designer(app, place, place).add(),
      () =>
        own.arrange((draft) => {
          intoNewBox(draft, 'Yeni', 'revision')
        }, 'isometric'),
    ]
    for (const change of since) {
      const { id } = await arrange()
      expect((await own.design()).undo).toMatchObject({ patchId: id })
      await change()
      expect((await own.design()).undo).toBeNull()
      const untouched = await rowsOf(place)
      expect(codeIn(await own.revert(id))).toBe('409 not_latest')
      expect(await rowsOf(place)).toBe(untouched)
    }
  })

  it('by the card alone: the panel of a table does not offer it, nor the card that of a table', async () => {
    const place = await readyPlace(app)
    const [card, table] = [cardDesigner(app, place, place), designer(app, place, place)]
    const ofCard = await card.arrange((draft) => {
      hide(draft, 'noi_no')
    })
    const untouched = await rowsOf(place)
    expect(dataIn(await table.design())['undo']).toBeNull()
    expect(codeIn(await table.revert(ofCard.id))).toBe('404 not_found')
    // nor another card
    expect((await card.design('isometric')).undo).toBeNull()
    expect(codeIn(await card.revert(ofCard.id, {}, 'isometric'))).toBe('404 not_found')
    expect(await rowsOf(place)).toBe(untouched)

    const ofTable = await table.arrange({ hidden: ['wps'] })
    expect((await card.design()).undo).toBeNull()
    expect(codeIn(await card.revert(ofTable.id))).toBe('404 not_found')
    expect(codeIn(await table.revert(ofTable.id))).toBe('201')
    expect(codeIn(await card.revert(randomUUID()))).toBe('404 not_found')
  })
})

describe('D5: of two who may arrange it one does not see everything', () => {
  it('that one hears of nothing that is closed to them, and moves nothing of it', async () => {
    const place = await readyPlace(app)
    const { manager, planner } = await plannersOf(place)
    const [full, own] = [cardDesigner(app, place, manager), cardDesigner(app, place, planner)]
    // before anybody has arranged it as well as after
    const heard: Answer[] = [await own.sendDesign()]
    await full.arrange((draft) => {
      hide(draft, 'noi_no', 'noi_date')
      intoNewBox(draft, 'Yeni', 'size_inch', 'thickness_mm')
      boxOf(draft, 'group:sides').off = true
    })
    heard.push(await own.sendDesign())
    const seen = await own.design()
    expect(seen.hidden.map(({ name }) => name)).toEqual(['noi_date'])
    expect(placeOf(seen, 'thickness_mm')).toMatchObject({ label: { en: 'Yeni' } })

    const before = await full.design()
    const places = (design: Design): unknown =>
      ['noi_no', 'size_inch', 'group:sides'].map((name) => placeOf(design, name))
    const move = await own.arranging((draft) => {
      intoNewBox(draft, 'Kaynak', 'wps', 'process')
      draft.hidden = []
      boxOf(draft, 'rest').fields = [...boxOf(draft, 'rest').fields, 'noi_date']
    })
    heard.push(await own.send({ ...move, confirmed: false }), await own.send(move))
    const after = await full.design()
    expect(places(after)).toEqual(places(before))
    expect(after.hidden.map(({ name }) => name)).toEqual(['noi_no'])

    // the box of what they do not see goes: that is not lost, and nobody is told
    const remove = await own.arranging((draft) => {
      boxOf(draft, 'rest').fields = [...boxOf(draft, 'rest').fields, ...take(draft, 'thickness_mm')]
    })
    const [asked, done] = [
      await own.send({ ...remove, confirmed: false }),
      await own.send(remove),
    ] as const
    heard.push(asked, done, await own.sendDesign())
    expect(dataIn(asked)).toMatchObject({
      effect: {
        boxes: { removed: [{ label: { en: 'Yeni' } }] },
        fields: { moved: [{ name: 'thickness_mm' }], hidden: [] },
      },
    })
    const last = await full.design()
    expect(placeOf(last, 'size_inch')).toMatchObject({ box: 'rest', off: false })
    expect([placeOf(last, 'noi_no'), placeOf(last, 'group:sides')]).toEqual([
      ...[placeOf(before, 'noi_no'), placeOf(before, 'group:sides')],
    ])
    // what the page is told of the last change is that there is one
    expect(Object.keys((await own.design()).undo ?? {}).toSorted()).toEqual(['at', 'patchId'])
    for (const answer of heard) {
      expect(answer[0]).toBeLessThan(300)
      expect(JSON.stringify(answer)).not.toMatch(CLOSED_WORDS)
    }
    // not vacuous
    expect(JSON.stringify(last)).toMatch(CLOSED_WORDS)
  })

  it('and is refused what is closed to them as what is not there', async () => {
    const own = cardDesigner(app, still, crew.planner)
    const untouched = await rowsOf(still)
    const refused = async (edit: (draft: Draft) => void): Promise<Answer> =>
      own.send(await own.arranging(edit))
    const wrong = [400, { error: expect.objectContaining({ code: 'validation_failed' }) as object }]
    for (const put of [
      (name: string) => (draft: Draft) => {
        draft.hidden = [name]
      },
      (name: string) => (draft: Draft) => {
        intoNewBox(draft, 'Yeni', 'wps')
        boxOf(draft, 'wps').fields = ['wps', name]
      },
    ]) {
      const never = await refused(put('no_such_field'))
      expect(never).toMatchObject(wrong)
      expect(fieldsIn(never)).toEqual([{ field: 'fields', rule: 'enum' }])
      for (const name of ['noi_no', 'size_inch', 'group:sides', 'wps'])
        expect(await refused(put(name)), name).toEqual(never)
    }
    expect(await rowsOf(still)).toBe(untouched)
  })
})

describe('what is refused', () => {
  const closing = (draft: Draft): void => {
    boxOf(draft, 'rest').off = true
  }

  it('D6: 403 whoever may not change the roles; 404 another project, and a type that is not read', async () => {
    const elsewhere = await readyPlace(app)
    const own = cardDesigner(app, still, still)
    const good = await own.arranging(closing)
    const untouched = [await rowsOf(still), await rowsOf(elsewhere)]
    const all = async (who: Who, type?: string): Promise<readonly string[]> => {
      const theirs = cardDesigner(app, still, who)
      const person = who.user.id
      return [
        await theirs.sendDesign(type),
        await theirs.send({ ...good, person, confirmed: false }, type),
        await theirs.send({ ...good, person }, type),
        await theirs.revert(randomUUID(), {}, type),
      ].map(codeIn)
    }
    const each = (code: string): readonly string[] => [code, code, code, code]
    for (const who of [crew.builder, crew.sub])
      expect(await all(who)).toEqual(each('403 forbidden'))
    expect(await all(elsewhere)).toEqual(each('404 not_found'))
    // may arrange a card, but not that of what they do not read: as of a type that is none
    expect(await all(crew.clerk)).toEqual(each('404 not_found'))
    expect(await all(crew.clerk, 'no_such_type')).toEqual(each('404 not_found'))
    expect(codeIn(await cardDesigner(app, still, crew.clerk).sendDesign('isometric'))).toBe('200')
    expect(await all(still, 'no_such_type')).toEqual(each('404 not_found'))
    // the version of one project means nothing in another
    const there = cardDesigner(app, elsewhere, elsewhere)
    expect(codeIn(await there.send({ ...good, person: elsewhere.user.id }))).toBe(
      '409 definition_changed',
    )
    expect([await rowsOf(still), await rowsOf(elsewhere)]).toEqual(untouched)
    // not vacuous
    const sent = { ...good, person: crew.manager.user.id, confirmed: false }
    expect(codeIn(await cardDesigner(app, still, crew.manager).send(sent))).toBe('200')
  })

  it('D6: a change that was made is not taken back by who does not read the type', async () => {
    const place = await readyPlace(app)
    const { clerk, planner } = await plannersOf(place)
    const { id } = await cardDesigner(app, place, planner).arrange(closing)
    const untouched = await rowsOf(place)
    expect(codeIn(await cardDesigner(app, place, clerk).revert(id))).toBe('404 not_found')
    expect(await rowsOf(place)).toBe(untouched)
    // whoever may arrange it takes back what another one did
    expect(codeIn(await cardDesigner(app, place, place).revert(id))).toBe('201')
  })

  it('D6: 409 another definition by now, an archived project', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const [own, theirs] = [cardDesigner(app, place, place), cardDesigner(app, place, manager)]
    const early = await own.arranging(closing)
    const { id } = await theirs.arrange((draft) => {
      hide(draft, 'noi_no')
    })
    for (const confirmed of [false, true])
      expect(codeIn(await own.send({ ...early, confirmed }))).toBe('409 definition_changed')
    const sent = await own.arranging(closing)
    await archive(place)
    const untouched = await rowsOf(place)
    for (const confirmed of [false, true])
      expect(codeIn(await own.send({ ...sent, confirmed }))).toBe('409 project_archived')
    expect(codeIn(await own.revert(id))).toBe('409 project_archived')
    expect(codeIn(await own.sendDesign())).toBe('409 project_archived')
    expect(await rowsOf(place)).toBe(untouched)
  })

  it('D6: a definition that does not pass the rules of today: said when it opens, and refused', async () => {
    const place = await readyPlace(app)
    const document = await latest(place)
    const views = partsOf(document, 'views')
    await forceDefinition(harness().db, place, {
      ...document,
      views: { ...views, [LOG]: { ...views[LOG], filters: ['no_such'] } },
    })
    const own = cardDesigner(app, place, place)
    expect((await own.design()).isOutdated).toBe(true)
    const untouched = await rowsOf(place)
    for (const confirmed of [false, true])
      expect(codeIn(await own.send(await own.arranging(closing, { confirmed })))).toBe(
        '409 definition_outdated',
      )
    expect(await rowsOf(place)).toBe(untouched)
  })

  it('409 person_changed, before the limit of the hour; 429 after it, with the tables together', async () => {
    const limiter = createRateLimiter({ now: () => 0, limit: 2 })
    const small = harness().app({
      packages: catalog,
      logger: log.logger,
      projects: { tableLimiter: limiter },
    }).app
    const own = cardDesigner(small, still, still)
    const sent = await own.arranging(closing, { confirmed: false })
    const other = crew.manager.user.id
    expect(codeIn(await own.send({ ...sent, person: other }))).toBe('409 person_changed')
    expect(codeIn(await own.revert(randomUUID(), { person: other }))).toBe('409 person_changed')
    const theirs = `/cards/weld/design?person=${other}`
    expect(codeIn(await ask(small, still, still.projectId, theirs))).toBe('409 person_changed')
    expect(codeIn(await own.send(sent))).toBe('200')
    const table = designer(small, still, still)
    const asked = await table.arranging({ hidden: ['wps'], confirmed: false })
    expect(codeIn(await table.sendLayout(asked))).toBe('200')
    expect(codeIn(await own.send(sent))).toBe('429 rate_limited')
  })

  const REST = { id: 'rest', fields: [] }
  const tabWith = (box: object): object => ({ tabs: [{ id: 'general', boxes: [box] }] })
  it.each<[string, object, string]>([
    ['no tabs', { tabs: undefined }, 'tabs'],
    ['tabs that are a text', { tabs: 'general' }, 'tabs'],
    ['a tab that is none', { tabs: [null] }, 'tabs'],
    ['a tab that says no id', { tabs: [{ boxes: [REST] }] }, 'tabs'],
    ['a tab without boxes', { tabs: [{ id: 'general' }] }, 'tabs'],
    ['a name for each language', { tabs: [{ id: null, label: { en: 'A' }, boxes: [] }] }, 'tabs'],
    ['something else in a tab', { tabs: [{ id: null, boxes: [], off: true }] }, 'tabs'],
    ['a box that is a list', tabWith([]), 'tabs'],
    ['a box without fields', tabWith({ id: 'rest' }), 'tabs'],
    ['a number for a field', tabWith({ id: 'rest', fields: [7] }), 'tabs'],
    ['a box that is closed by a text', tabWith({ ...REST, off: 'yes' }), 'tabs'],
    ['something else in a box', tabWith({ ...REST, columns: [] }), 'tabs'],
    ['more tabs than anybody has', { tabs: Array(61).fill({ id: null, boxes: [] }) }, 'tabs'],
    ['more names than anybody has', { hidden: Array(801).fill('a') }, 'hidden'],
    ['nothing said of what is hidden', { hidden: undefined }, 'hidden'],
    ['an object in it', { hidden: [{ name: 'wps' }] }, 'hidden'],
    ['no agreement and no question', { confirmed: undefined }, 'confirmed'],
    ['a part of the definition', { card_layout: {} }, '?'],
    ['an id that is none', { id: 'x' }, 'id'],
    ['nobody it is asked for', { person: undefined }, 'person'],
    ['a version that is none', { baseVersionId: 'x' }, 'baseVersionId'],
  ])('400: %s', async (_name, over, at) => {
    const own = cardDesigner(app, still, still)
    const answer = await own.send(await own.arranging(closing, over))
    expect(codeIn(answer)).toBe('400 validation_failed')
    expect(fieldsIn(answer)).toEqual([{ field: at, rule: 'invalid' }])
  })

  it('400: a page that does not say for whom it asks, or says something else', async () => {
    const at = (rest: string): Promise<Answer> =>
      ask(app, still, still.projectId, `/cards/weld/design${rest}`)
    const person = `person=${still.user.id}`
    for (const [rest, field] of [
      ['', 'person'],
      ['?person=x', 'person'],
      [`?${person}&${person}`, 'person'],
      [`?${person}&more=1`, '?'],
    ] as const)
      expect(fieldsIn(await at(rest)), rest).toEqual([{ field, rule: 'invalid' }])
  })

  it('400: what the engine refuses, by where and why and no more', async () => {
    const own = cardDesigner(app, still, still)
    const why = async (edit: (draft: Draft) => void): Promise<unknown> => {
      const answer = await own.send(await own.arranging(edit))
      expect(codeIn(answer)).toBe('400 validation_failed')
      const { error } = answer[1] as { error: object }
      expect(Object.keys(error).toSorted()).toEqual(['code', 'details'])
      return fieldsIn(answer)
    }
    expect(await why(() => undefined)).toEqual([{ field: '$', rule: 'same' }])
    expect(
      await why((draft) => {
        intoNewBox(draft, ' ', 'wps')
      }),
    ).toEqual([{ field: 'tabs/0/boxes/0/label', rule: 'minLength' }])
    // the limit of the engine is told by the engine
    expect(
      await why((draft) => {
        const free = ['rest', 'iso', 'wps'].flatMap((what) => boxOf(draft, what).fields)
        for (const [n, name] of free.entries())
          draft.tabs.push({
            ...{ id: null, label: `T${String(n)}` },
            boxes: [{ id: null, label: 'B', fields: take(draft, name) }],
          })
      }),
    ).toEqual([{ field: 'tabs', rule: 'maxItems' }])
  })
})

describe('one request is done once', () => {
  it('D6: the same one again is answered as it was; under its id anything else is a conflict', async () => {
    const place = await readyPlace(app)
    const own = cardDesigner(app, place, place)
    const { manager } = await crewOf(app, harness().db, place)
    const sent = await own.arranging((draft) => {
      hide(draft, 'noi_no')
    })
    const first = applied(await own.send(sent))
    const written = await rowsOf(place)
    for (const confirmed of [true, false]) {
      const again = await own.send({ ...sent, confirmed })
      expect([again[0], dataIn(again)]).toEqual([200, { result: 'applied', change: first }])
    }
    const conflict = '409 conflict'
    expect(codeIn(await own.send({ ...sent, hidden: [] }))).toBe(conflict)
    // the same words about another card, and of somebody else
    expect(codeIn(await own.send(sent, 'isometric'))).toBe(conflict)
    const theirs = cardDesigner(app, place, manager)
    expect(codeIn(await theirs.send({ ...sent, person: manager.user.id }))).toBe(conflict)
    // nor is a change of the card taken for one of a table, or for being taken back
    const { id } = first
    const table = designer(app, place, place)
    expect(codeIn(await table.sendLayout(await table.arranging({ hidden: ['wps'], id })))).toBe(
      conflict,
    )
    expect(codeIn(await own.revert(id, { id }))).toBe(conflict)
    expect(await rowsOf(place)).toBe(written)

    const undo = { id: randomUUID() }
    const answers = [await own.revert(id, undo), await own.revert(id, undo)] as const
    expect(answers.map(codeIn)).toEqual(['201', '200'])
    expect(applied(answers[1])).toEqual(applied(answers[0]))
    expect(codeIn(await own.revert(id, undo, 'isometric'))).toBe(conflict)
    expect(codeIn(await table.revert(id, undo))).toBe(conflict)
  })

  it('two clicks at the same moment give one arrangement; of two people the second is told', async () => {
    const place = await readyPlace(app)
    const { manager } = await crewOf(app, harness().db, place)
    const [own, theirs] = [cardDesigner(app, place, place), cardDesigner(app, place, manager)]
    const sent = await own.arranging((draft) => {
      hide(draft, 'noi_no')
    })
    const other = await theirs.arranging((draft) => {
      hide(draft, 'noi_date')
    })
    const late: Promise<Answer>[] = []
    const first = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.send(sent)],
      () => {
        late.push(own.send(sent), theirs.send(other))
        return Promise.resolve()
      },
    )
    const answers = [...first, ...(await Promise.all(late))].map(codeIn)
    expect(answers.toSorted()).toEqual(['200', '201', '409 definition_changed'])
    expect(await documentsOf(harness().db, place.projectId)).toHaveLength(2)
    expect((await own.design()).hidden.map(({ name }) => name)).toEqual(['noi_no'])
  })

  it('and what the person may do is asked again when it is their turn', async () => {
    const place = await readyPlace(app)
    const { planner } = await plannersOf(place)
    const own = cardDesigner(app, place, planner)
    const sent = await own.arranging((draft) => {
      hide(draft, 'noi_date')
    })
    const become = async (role: string): Promise<readonly Answer[]> =>
      whileWaiting(
        harness().db,
        place.projectId,
        () => [own.send(sent)],
        (client) =>
          client.query(
            'update project_member set role_keys = $3 where project_id = $1 and user_id = $2',
            [place.projectId, planner.user.id, [role]],
          ),
      )
    expect((await become('clerk')).map(codeIn)).toEqual(['404 not_found'])
    await asOwner(harness().db, [
      [
        `update project_member set role_keys = '{planner}' where project_id = $1 and user_id = $2`,
        [place.projectId, planner.user.id],
      ],
    ])
    expect((await become('read_only')).map(codeIn)).toEqual(['403 forbidden'])
    expect(layoutIn(await latest(place))).toBeUndefined()
  })

  it('also before it is taken back', async () => {
    const place = await readyPlace(app)
    const { planner } = await plannersOf(place)
    const own = cardDesigner(app, place, planner)
    const { id } = await own.arrange((draft) => {
      hide(draft, 'noi_date')
    })
    const written = layoutIn(await latest(place))
    const answers = await whileWaiting(
      harness().db,
      place.projectId,
      () => [own.revert(id)],
      (client) =>
        client.query(
          `update project_member set role_keys = '{clerk}' where project_id = $1 and user_id = $2`,
          [place.projectId, planner.user.id],
        ),
    )
    expect(answers.map(codeIn)).toEqual(['404 not_found'])
    expect(layoutIn(await latest(place))).toEqual(written)
  })
})

it('the log says who arranged which card, never what is on it nor what it is called', () => {
  const lines = log
    .text()
    .split('\n')
    .filter((line) => line.includes('arrange_card'))
  expect(lines.length).toBeGreaterThan(5)
  expect(lines.some((line) => line.includes('"card":"weld"'))).toBe(true)
  for (const line of lines) expect(line).not.toMatch(/noi_|wps|Yeni|Kaynak|thickness/iu)
  expect(log.text()).not.toContain('table change broken')
  expect(log.text()).not.toContain('column rejected')
})
