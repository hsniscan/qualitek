// Who is told of which operation on the records decision 0020 opened to the narrow roles of the ready packages: the report
// several subcontractors share, the spool of the company that erects, the work of an inspection company and the test
// package with the welds of others (§1, §4 to §6). The sentences are those of the decision and of 0019 §8.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { describe, expect, it } from 'vitest'
import { askOperations, LIMITS } from '../../src/access/operation-list.ts'
import { nameableId } from '../../src/access/actor.ts'
import { writeChange } from '../../src/index.ts'
import type { Access, ChangePlace } from '../../src/index.ts'
import { addHistory } from './history.ts'
import type { TestChange } from './history.ts'
import { packagesWorld } from './packages-world.ts'
import type { PartyName } from './packages-world.ts'
import { assignment, link } from './world.ts'
import type { TestLink, TestRecord } from './world.ts'
import { NO_DOUBTS } from '../support.ts'

const project = packagesWorld()
const { add, as, end, idOf, made, remove, toParty, unlink } = project
const sub = (name: PartyName): Access => as('subcon_quality', name)
const inspector = (name: PartyName = 'INSPECTOR'): Access => as('third_party', name)
const boss = (): Access => as('qc_engineer', null)

const change = (
  record: TestRecord,
  place: ChangePlace,
  after: unknown,
  more: Partial<TestChange> = {},
): TestChange => ({
  ...{ record, ...writeChange(place), link: null, party: null, before: null, after },
  ...more,
})
const field = (r: TestRecord, name: string): TestChange =>
  change(r, { at: 'field', field: name }, 'x')
const opened = (r: TestRecord): TestChange => change(r, { at: 'created' }, true)
const linked = (from: TestRecord, l: TestLink): TestChange => {
  const place = { at: 'link', field: l.field, linkId: l.id } as const
  return change(from, place, { id: l.to, position: l.position }, { link: l })
}
const part = (from: TestRecord, l: TestLink, name: string): TestChange =>
  change(from, { at: 'linkPart', field: l.field, linkId: l.id, part: name }, 'x', { link: l })

type Operations = Readonly<Record<string, readonly TestChange[]>>
interface Told {
  /** How many records of each operation somebody is told of; one they are not told of is not there. */
  readonly of: (who: Access) => Promise<Record<string, number>>
}

let histories = 0
/** Each operation was done by somebody of the main contractor, or of the company named. */
async function history(operations: Operations, party: PartyName = 'MAIN'): Promise<Told> {
  histories += 1
  const world = project.world()
  const names = Object.keys(operations)
  const idAt = (n: number): string =>
    `0190c100-${String(histories).padStart(4, '0')}-7000-8000-${String(n).padStart(12, '0')}`
  const owner = { query: project.run } as unknown as pg.Client
  const by = { kind: 'edit', actor: world.userId, party: idOf(party) }
  await addHistory(
    owner,
    world,
    [],
    names.map((name, n) => ({ id: idAt(n), ...by, changes: operations[name] ?? [] })),
  )
  return {
    of: async (who) => {
      const viewer = { access: who, people: null, models: NO_DOUBTS, userId: randomUUID() }
      const ways = [
        LIMITS,
        { ...LIMITS, changes: 0 },
        { ...LIMITS, changes: 0, fetched: { records: -1, changes: 0 } },
      ]
      const answers = await Promise.all(
        ways.map((limits) =>
          project.inScope((tx, at) => askOperations(tx, viewer, { limit: 100 }, at, limits)),
        ),
      )
      const [first = [], ...others] = answers.map((all) =>
        all.map(({ id, records }) => [names[Number(id.slice(-12))] ?? '', records] as const),
      )
      for (const other of others) expect(other).toEqual(first)
      return Object.fromEntries(first)
    },
  }
}

describe('a report with the welds of two subcontractors (61; §1)', () => {
  async function shared(): Promise<Record<'a' | 'b' | 'mixed', TestRecord> & { told: Told }> {
    const [a, b] = [made('weld', 'a', { party: 'A' }), made('weld', 'b', { party: 'B' })]
    const mixed = made('ndt_report', 'mixed', { party: 'NDT' })
    const onlyB = made('ndt_report', 'onlyB', { party: 'NDT' })
    const [ofA, ofB, alone] = [
      link(mixed, 'welds', a),
      link(mixed, 'welds', b, { position: 1 }),
      link(onlyB, 'welds', b),
    ]
    await add([a, b, mixed, onlyB], [ofA, ofB, alone])
    const told = await history({
      'the report is written': [opened(mixed), field(mixed, 'report_no')],
      'its file': [field(mixed, 'report_file')],
      'the weld of A put in': [linked(mixed, ofA)],
      'the weld of B put in': [linked(mixed, ofB)],
      'the result of B': [part(mixed, ofB, 'result')],
      'both results': [part(mixed, ofA, 'result'), part(mixed, ofB, 'result')],
      'the report of B alone': [field(onlyB, 'report_file'), linked(onlyB, alone)],
      'both reports': [field(mixed, 'technician'), field(onlyB, 'technician')],
      'the welds themselves': [field(a, 'weld_date'), field(b, 'weld_date')],
    })
    return { a, b, mixed, told }
  }
  const ALWAYS = { 'the report is written': 1, 'its file': 1, 'both results': 1 }

  it('tells each of the report and its file, and of its own welds in it and no other', async () => {
    const { told } = await shared()
    expect(await told.of(sub('A'))).toEqual({
      ...ALWAYS,
      ...{ 'the weld of A put in': 1, 'both reports': 1, 'the welds themselves': 1 },
    })
    expect(await told.of(sub('B'))).toEqual({
      ...ALWAYS,
      ...{ 'the weld of B put in': 1, 'the result of B': 1, 'the report of B alone': 1 },
      ...{ 'both reports': 2, 'the welds themselves': 1 },
    })
    expect(await told.of(sub('C'))).toEqual({})
    // the NDT company wrote both; no weld was sent to it by a request, so none of them is a change it is told of
    expect(await told.of(as('ndt_contractor', 'NDT'))).toEqual({
      ...{ 'the report is written': 1, 'its file': 1 },
      ...{ 'the report of B alone': 1, 'both reports': 2 },
    })
    expect(Object.keys(await told.of(boss()))).toHaveLength(9)
  })

  it.each([
    [
      'is taken out of the report',
      1,
      (all: Record<'a' | 'mixed', TestRecord>) => unlink(all.mixed, all.a),
    ],
    ['goes to another company', 0, ({ a }: Record<'a' | 'mixed', TestRecord>) => toParty(a, 'C')],
    ['is deleted', 0, ({ a }: Record<'a' | 'mixed', TestRecord>) => remove(a)],
  ])('closes with the last weld of the company: it %s', async (_how, ownWelds, lose) => {
    const all = await shared()
    await lose(all)
    expect(await all.told.of(sub('A'))).toEqual(ownWelds === 1 ? { 'the welds themselves': 1 } : {})
  })
})

describe('the spool of a company that erects (64; §4)', () => {
  it('tells of its number, not of when it was opened or of the welds on it', async () => {
    const erected = made('isometric', 'erected', { party: 'B', second: 'A' })
    const fabricated = made('isometric', 'fabricated', { party: 'A', second: 'B' })
    const [theirs, ours] = [
      made('spool', 'theirs', { party: 'B' }),
      made('spool', 'ours', { party: 'B' }),
    ]
    const other = made('spool', 'other', { party: 'B' })
    const [weldB, weldA] = [made('weld', 'b', { party: 'B' }), made('weld', 'a', { party: 'A' })]
    const [onB, onA] = [link(weldB, 'spool', theirs), link(weldA, 'spool', ours)]
    await add(
      [erected, fabricated, theirs, ours, other, weldA, weldB],
      [
        ...[theirs, ours].map((s) => link(s, 'iso', erected)),
        ...[link(other, 'iso', fabricated), onB, onA],
      ],
    )
    const told = await history({
      'a spool is opened': [opened(theirs)],
      'opened with its number': [opened(theirs), field(theirs, 'spool_no')],
      'one with our welds only is opened': [opened(ours)],
      'a weld of the other company on it': [linked(weldB, onB), field(weldB, 'weld_no')],
      'our weld on a spool': [linked(weldA, onA)],
      'a spool on what we fabricate': [field(other, 'spool_no')],
      'all three': [theirs, ours, other].map((s) => field(s, 'spool_no')),
    })
    expect(await told.of(sub('A'))).toEqual({
      ...{ 'opened with its number': 1, 'one with our welds only is opened': 1 },
      ...{ 'our weld on a spool': 1, 'all three': 2 },
    })
    expect(Object.keys(await told.of(sub('B')))).toHaveLength(6)
    // the isometric is given to somebody else to erect: the spool is closed, and with it the link of our own weld to it
    await toParty(erected, 'C', 'second_party_id')
    expect(await told.of(sub('A'))).toEqual({})
    expect(await told.of(sub('C'))).toEqual({ 'opened with its number': 1, 'all three': 2 })
  })
})

describe('the work of an inspection company (65; §5)', () => {
  it('tells of the weld given, of its isometric in the fields shown and of the report with its file', async () => {
    const iso = made('isometric', 'iso', { party: 'A', second: 'B' })
    const [given, beside] = [
      made('weld', 'given', { party: 'A' }),
      made('weld', 'beside', { party: 'B' }),
    ]
    const report = made('ndt_report', 'report', { party: 'NDT2' })
    const [ofGiven, ofBeside] = [
      link(report, 'welds', given),
      link(report, 'welds', beside, { position: 1 }),
    ]
    const [ours, rivals] = [assignment(given, idOf('INSPECTOR')), assignment(given, idOf('NDT'))]
    const onIso = [given, beside].map((w) => link(w, 'iso', iso))
    await add([iso, given, beside, report], [...onIso, ofGiven, ofBeside], [ours, rivals])
    const work = (a: typeof ours): TestChange =>
      change(given, { at: 'assignment', assignmentId: a.id }, a.party, { party: a.party })
    const told = await history(
      {
        'given to us': [work(ours)],
        'given to another as well': [work(rivals)],
        'the drawing': [field(iso, 'drawing')],
        'the isometric is opened': [opened(iso), field(iso, 'uploaded_by')],
        'the file of the report': [field(report, 'report_file')],
        'our weld in the report': [linked(report, ofGiven)],
        'the weld beside it in the report': [
          linked(report, ofBeside),
          part(report, ofBeside, 'result'),
        ],
        'the weld beside it': [field(beside, 'weld_date')],
        'both welds': [field(given, 'weld_date'), field(beside, 'weld_date')],
      },
      'A',
    )
    const OURS = {
      ...{ 'the drawing': 1, 'the file of the report': 1, 'our weld in the report': 1 },
      'both welds': 1,
    }
    expect(await told.of(inspector())).toEqual({ ...OURS, 'given to us': 1 })
    expect(await told.of(inspector('NDT'))).toEqual({ ...OURS, 'given to another as well': 1 })
    // the owner of the weld is told of no company the work was given to; whoever gives it, of both
    expect(await told.of(sub('A'))).not.toHaveProperty('given to us')
    expect(await told.of(boss())).toMatchObject({ 'given to us': 1, 'given to another as well': 1 })
    await end(given, 'INSPECTOR')
    expect(await told.of(inspector())).toEqual({})
  })

  it('names nobody of another company, and its own people and everybody to whoever sees all', async () => {
    const weld = made('weld', 'w', { party: 'A' })
    await add([weld], [], [assignment(weld, idOf('INSPECTOR'))])
    await history({ dated: [field(weld, 'weld_date')] }, 'A')
    const actorFor = async (who: Access): Promise<string> => {
      const viewer = { access: who, people: null, models: NO_DOUBTS, userId: randomUUID() }
      const [seen] = await project.inScope((tx, at) =>
        askOperations(tx, viewer, { limit: 1 }, at, LIMITS),
      )
      if (seen === undefined) throw new Error('nothing told')
      return 'other' in seen.actor ? 'other' : nameableId(seen.actor)
    }
    const { userId } = project.world()
    expect(await actorFor(inspector())).toBe('other')
    expect(await actorFor(sub('A'))).toBe(userId)
    expect(await actorFor(boss())).toBe(userId)
    // the weld goes to another subcontractor: the work of that day stays that of A
    await toParty(weld, 'B')
    expect(await actorFor(sub('B'))).toBe('other')
  })
})

describe('a test package with the welds of others (66; §6)', () => {
  it('tells its owner of every paper and punch in it, and of no weld and no person of another company', async () => {
    const [pack, foreign] = [
      made('test_package', 'pack', { party: 'A' }),
      made('test_package', 'foreign', { party: 'B' }),
    ]
    const [paper, punch, elsewhere] = [
      made('tp_document', 'paper'),
      made('punch_item', 'punch', { party: 'B' }),
      made('punch_item', 'elsewhere', { party: 'B' }),
    ]
    const [weldA, weldB] = [made('weld', 'a', { party: 'A' }), made('weld', 'b', { party: 'B' })]
    const someone = made('staff', 'someone', { party: 'B' })
    const [closedBy, inPack, ofB, ofA] = [
      link(punch, 'closed_by', someone),
      link(punch, 'test_package', pack),
      link(weldB, 'test_package', pack),
      link(weldA, 'test_package', foreign),
    ]
    await add(
      [pack, foreign, paper, punch, elsewhere, weldA, weldB, someone],
      [
        ...[closedBy, inPack, ofB, ofA],
        ...[link(paper, 'test_package', pack), link(elsewhere, 'test_package', foreign)],
      ],
    )
    const told = await history(
      {
        'a paper is signed': [field(paper, 'signed_file')],
        'a punch of B': [field(punch, 'description')],
        'a punch of B in the package of A': [linked(punch, inPack)],
        'who closed it': [linked(punch, closedBy)],
        'a punch in the package of B': [field(elsewhere, 'description')],
        'a weld of B in the package of A': [linked(weldB, ofB)],
        'a weld of A in the package of B': [linked(weldA, ofA)],
        'the pressure': [field(pack, 'test_pressure_bar')],
      },
      'B',
    )
    expect(await told.of(sub('A'))).toEqual({
      ...{ 'a paper is signed': 1, 'the pressure': 1 },
      ...{ 'a punch of B': 1, 'a punch of B in the package of A': 1 },
    })
    // B has the punch by its responsibility, not the package or its papers
    expect(await told.of(sub('B'))).toEqual({
      ...{ 'a punch of B': 1, 'who closed it': 1, 'a punch in the package of B': 1 },
    })
    expect(await told.of(sub('C'))).toEqual({})
    await toParty(pack, 'C')
    expect(await told.of(sub('A'))).toEqual({})
  })
})
