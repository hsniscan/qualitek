// The ready packages on made-up records (decision 0014, "Testler": WPS, İzometri, İki işi yapan firma, Atama, Bağdan geçen
// değer). What decision 0020 opened has a file of its own, packages-opened.db.test.ts.
import { describe, expect, it } from 'vitest'
import type { Access } from '../../src/index.ts'
import { cell, keysIn, packagesWorld, READY, STRICT } from './packages-world.ts'
import type { PartyName } from './packages-world.ts'
import { askList } from './reader.ts'
import { link } from './world.ts'
import type { TestLink, TestRecord } from './world.ts'

const compiled = READY
const {
  add,
  as,
  end,
  everything,
  give,
  idOf,
  inScope,
  keys,
  made,
  one,
  read,
  remove,
  run,
  ...more
} = packagesWorld()
const { toParty, unlink, withRoles, world } = more
const [MAIN, MAIN2, A, B] = ['MAIN', 'MAIN2', 'A', 'B'] as const
const [NDT, NDT2, INSPECTOR] = ['NDT', 'NDT2', 'INSPECTOR'] as const
const subcontractor = (name: PartyName): Access => as('subcon_quality', name)

// the engine can still close a file; the packages do not ask for it any more (0020 §1, §5, §6)
describe('a definition that keeps the files of mixed work closed (tools/fixtures/access_example.json)', () => {
  const strict = (role: string, name: PartyName | null): Access => as(role, name, STRICT)
  const subcontractor = (name: PartyName): Access => strict('subcon_quality', name)
  const FILE = 'report_file'
  type Reports = Record<'a1' | 'a2' | 'b1' | 'onlyA' | 'mixed' | 'onlyB' | 'empty', TestRecord>
  async function reports(): Promise<Reports> {
    const records = {
      a1: made('weld', 'a1', { party: A }),
      a2: made('weld', 'a2', { party: A }),
      b1: made('weld', 'b1', { party: B }),
      onlyA: made('ndt_report', 'onlyA', { party: NDT }),
      mixed: made('ndt_report', 'mixed', { party: NDT }),
      onlyB: made('ndt_report', 'onlyB', { party: NDT2 }),
      empty: made('ndt_report', 'empty', { party: NDT }),
    }
    const { a1, a2, b1, onlyA, mixed, onlyB } = records
    const links: Record<string, TestLink> = {
      a1: link(onlyA, 'welds', a1, { through: { result: 'acc-a1' } }),
      a2: link(onlyA, 'welds', a2, { position: 1 }),
      mixedA: link(mixed, 'welds', a1, { through: { result: 'acc-mixed' } }),
      mixedB: link(mixed, 'welds', b1, { position: 1, through: { result: 'REJ-OF-B' } }),
      b1: link(onlyB, 'welds', b1),
    }
    await add(Object.values(records), Object.values(links))
    return records
  }
  const fileOf = async (who: Access, key: string): Promise<unknown> => {
    const r = await one(who, 'ndt_report', key)
    return FILE in r.values ? 'open' : r.closed.includes(FILE) ? 'closed' : 'missing'
  }

  it('is open to whose weld is in it; the file only when all of them are', async () => {
    await reports()
    expect(await keys(subcontractor(A), 'ndt_report')).toEqual(['mixed', 'onlyA'])
    expect(await keys(subcontractor(B), 'ndt_report')).toEqual(['mixed', 'onlyB'])
    expect(await fileOf(subcontractor(A), 'onlyA')).toBe('open')
    expect(await fileOf(subcontractor(A), 'mixed')).toBe('closed')
    expect(await fileOf(subcontractor(B), 'mixed')).toBe('closed')
    const mixed = await one(subcontractor(A), 'ndt_report', 'mixed')
    expect(cell(mixed, 'welds')).toMatchObject({ hasHidden: true })
    expect(keysIn(mixed, 'welds')).toEqual(['a1'])
    const all = await everything(subcontractor(A))
    for (const secret of ['REJ-OF-B', '<b1', '<onlyB', `<mixed:${FILE}`])
      expect(all, secret).not.toContain(secret)
    expect(all).toContain('acc-mixed')
  })

  it('who wrote it and who sees everything open the file of a mixed one', async () => {
    await reports()
    const writer = strict('ndt_contractor', NDT)
    expect(await keys(writer, 'ndt_report')).toEqual(['empty', 'mixed', 'onlyA'])
    for (const who of [writer, strict('qc_engineer', null)])
      expect(await fileOf(who, 'mixed')).toBe('open')
  })

  it('a weld that changes hands, is deleted or leaves the report changes the answer at once', async () => {
    const { a2, b1, onlyA, mixed } = await reports()
    // a2 goes to B: the report of A is mixed now, for both
    await toParty(a2, B)
    expect(await fileOf(subcontractor(A), 'onlyA')).toBe('closed')
    expect(await fileOf(subcontractor(B), 'onlyA')).toBe('closed')
    // a deleted weld opens the report to nobody and still stands in the file
    await remove(a2)
    expect(await keys(subcontractor(B), 'ndt_report')).toEqual(['mixed', 'onlyB'])
    expect(await fileOf(subcontractor(A), 'onlyA')).toBe('closed')
    // taken out of the report it no longer counts
    await unlink(onlyA, a2)
    expect(await fileOf(subcontractor(A), 'onlyA')).toBe('open')
    await unlink(mixed, b1)
    expect(await keys(subcontractor(B), 'ndt_report')).toEqual(['onlyB'])
    expect(await fileOf(subcontractor(A), 'mixed')).toBe('open')
  })

  it('the files of a test package follow the welds of the package, two steps away', async () => {
    const own = made('test_package', 'own', { party: A })
    const mixed = made('test_package', 'mixed', { party: A })
    const bare = made('test_package', 'bare', { party: A })
    const others = made('test_package', 'others', { party: B })
    const docs = [own, mixed, bare, others]
      .map((p, i) => made('tp_document', `doc${String(i)}`))
      .map((doc, i) => ({ doc, of: [own, mixed, bare, others][i] as TestRecord }))
    const welds = [
      { weld: made('weld', 'w1', { party: A }), of: own },
      { weld: made('weld', 'w2', { party: A }), of: mixed },
      { weld: made('weld', 'w3', { party: B }), of: mixed },
      { weld: made('weld', 'w4', { party: A }), of: others },
    ]
    await add(
      [own, mixed, bare, others, ...docs.map(({ doc }) => doc), ...welds.map(({ weld }) => weld)],
      [
        ...docs.map(({ doc, of }) => link(doc, 'test_package', of)),
        ...welds.map(({ weld, of }) => link(weld, 'test_package', of)),
      ],
    )
    const seen = await read(subcontractor(A), 'tp_document')
    expect(seen.map(({ key, closed }) => [key, closed])).toEqual([
      ['<doc0>', []],
      ['<doc1>', ['generated_file', 'signed_file']],
      ['<doc2>', ['generated_file', 'signed_file']],
    ])
    expect(seen.map(({ values }) => 'signed_file' in values)).toEqual([true, false, false])
  })

  it('the file of a report opens when every weld in it was given to the company', async () => {
    const inspector = strict('third_party', INSPECTOR)
    const [w1, w2] = [made('weld', 'w1', { party: A }), made('weld', 'w2', { party: B })]
    const report = made('ndt_report', 'report', { party: NDT2 })
    await add(
      [w1, w2, report],
      [link(report, 'welds', w1), link(report, 'welds', w2, { position: 1 })],
    )
    const file = async (): Promise<boolean> => {
      const { values, closed } = await one(inspector, 'ndt_report', 'report')
      expect('report_file' in values).toBe(!closed.includes('report_file'))
      return 'report_file' in values
    }
    // one of them to another company
    await give([w1, INSPECTOR], [w2, NDT])
    expect(await file()).toBe(false)
    await give([w2, INSPECTOR])
    expect(await file()).toBe(true)
    // a deleted weld still stands in the file, and it was given
    await remove(w2)
    expect(await file()).toBe(true)
    await end(w2, INSPECTOR)
    expect(await file()).toBe(false)
    await end(w1, INSPECTOR)
    expect(await keys(inspector, 'ndt_report')).toEqual([])
  })
})

describe('WPS and PQR (40)', () => {
  it('those of a main contractor are open to all subcontractors, the others to their owner', async () => {
    const main = made('wps', 'main', { party: MAIN })
    const ofA = made('wps', 'ofA', { party: A })
    const ofB = made('wps', 'ofB', { party: B })
    const nobody = made('wps', 'nobody')
    const main2 = made('wps', 'main2', { party: MAIN2 })
    const weld = made('weld', 'w', { party: A })
    const welder = made('welder', 'h', { party: A })
    await add(
      [main, main2, ofA, ofB, nobody, weld, welder],
      [
        ...[main, ofA, ofB, nobody].map((wps, position) =>
          link(welder, 'qualified_wps', wps, { position }),
        ),
        link(weld, 'wps', ofB),
      ],
    )
    expect(await keys(subcontractor(A), 'wps')).toEqual(['main', 'main2', 'ofA'])
    expect(await keys(subcontractor(B), 'wps')).toEqual(['main', 'main2', 'ofB'])
    expect(await keys(as('qc_engineer', null), 'wps')).toHaveLength(5)
    expect(await keys(as('ndt_contractor', NDT), 'wps')).toEqual([])
    // the scope of the inspection company shares nothing
    expect(await keys(as('third_party', INSPECTOR), 'wps')).toEqual([])
    const h = await one(subcontractor(A), 'welder', 'h')
    expect(keysIn(h, 'qualified_wps')).toEqual(['main', 'ofA'])
    expect(cell(await one(subcontractor(A), 'weld', 'w'), 'wps')).toEqual({
      items: [],
      hasHidden: true,
    })
    expect(await everything(subcontractor(A))).not.toMatch(/<ofB|<nobody/u)
    // the owner changes: closed to the one before at once
    await toParty(ofA, B)
    expect(await keys(subcontractor(A), 'wps')).toEqual(['main', 'main2'])
  })
})

describe('isometrics and lines (41)', () => {
  it('are open to the two companies they were given to, welded or not; lines follow them', async () => {
    const given = [
      made('isometric', 'shop', { party: A }),
      made('isometric', 'site', { party: B, second: A }),
      made('isometric', 'both', { party: A, second: A }),
      made('isometric', 'ofB', { party: B, second: B }),
      made('isometric', 'nobody'),
    ]
    const lines = given.map((iso) => made('line', `line-${iso.key.slice(1, -1)}`))
    const weld = made('weld', 'w', { party: A })
    const nobody = given[4] as TestRecord
    await add(
      [...given, ...lines, weld],
      [
        ...given.map((iso, i) => link(iso, 'line', lines[i] as TestRecord)),
        // a weld of A on an isometric nobody was given: the weld is seen, the isometric and its line are not
        link(weld, 'iso', nobody),
        link(weld, 'line', lines[4] as TestRecord),
      ],
    )
    const who = subcontractor(A)
    expect(await keys(who, 'isometric')).toEqual(['both', 'shop', 'site'])
    expect(await keys(who, 'line')).toEqual(['line-both', 'line-shop', 'line-site'])
    const w = await one(who, 'weld', 'w')
    expect([cell(w, 'iso'), cell(w, 'line')]).toEqual([
      { items: [], hasHidden: true },
      { items: [], hasHidden: true },
    ])
    for (const r of await read(who, 'line'))
      for (const total of ['weld_count', 'progress_percent'])
        expect(r.values).not.toHaveProperty(total)
    expect(await everything(who)).not.toMatch(/<ofB|<nobody|<line-ofB|<line-nobody/u)
    // its only isometric goes to somebody else
    await toParty(given[0] as TestRecord, B)
    expect(await keys(who, 'line')).toEqual(['line-both', 'line-site'])
  })
})

describe('an NDT company and one that does two jobs (42)', () => {
  it('sees the welds of its requests, whoever they are of, and of those only the counted fields', async () => {
    const [a, b, c] = [
      made('weld', 'a', { party: A }),
      made('weld', 'b', { party: B }),
      made('weld', 'c', { party: B }),
    ] as [TestRecord, TestRecord, TestRecord]
    const mine = made('ndt_request', 'mine', { party: A, second: NDT })
    const theirs = made('ndt_request', 'theirs', { party: B, second: NDT2 })
    await add(
      [a, b, c, mine, theirs],
      [link(mine, 'welds', a), link(mine, 'welds', b, { position: 1 }), link(theirs, 'welds', c)],
    )
    const who = as('ndt_contractor', NDT)
    expect(await keys(who, 'ndt_request')).toEqual(['mine'])
    expect(await keys(who, 'weld')).toEqual(['a', 'b'])
    const weld = await one(who, 'weld', 'b')
    const always = compiled.types.get('weld')?.key ?? []
    const listed = ['area', 'location', 'piping_class', 'size_inch', 'thickness_mm', 'weld_type']
    const plain = Object.keys(weld.values).filter((name) => name !== 'sides')
    expect(plain.sort()).toEqual([...new Set([...always, ...listed, 'company'])].sort())
    // a request cut to A does not open the weld of B to A
    expect(await keys(subcontractor(A), 'weld')).toEqual(['a'])
    expect(keysIn(await one(subcontractor(A), 'ndt_request', 'mine'), 'welds')).toEqual(['a'])
    expect(await everything(subcontractor(A))).not.toMatch(/<b[:>]|<c[:>]|<theirs/u)
  })

  it('its inspector sees none of the welds and tests the company was given for NDT', async () => {
    const [sent, opened] = [
      made('weld', 'sent', { party: A }),
      made('weld', 'opened', { party: B, created: NDT }),
    ] as [TestRecord, TestRecord]
    const request = made('ndt_request', 'request', { party: A, second: NDT })
    const test = made('wpqt_request', 'test', { party: A, second: NDT })
    const report = made('ndt_report', 'report', { party: NDT2 })
    await add(
      [sent, opened, request, test, report],
      [
        link(request, 'welds', sent),
        link(report, 'welds', sent),
        link(report, 'welds', opened, { position: 1 }),
      ],
    )
    const lab = as('ndt_contractor', NDT)
    expect([await keys(lab, 'weld'), await keys(lab, 'wpqt_request')]).toEqual([['sent'], ['test']])
    // nothing was assigned: only what the company owns or opened
    const inspector = as('third_party', NDT)
    expect(await keys(inspector, 'weld')).toEqual(['opened'])
    expect(await keys(inspector, 'wpqt_request')).toEqual([])
    expect(await keys(inspector, 'ndt_report')).toEqual([])
    // the report of a rival is open to neither
    expect(await keys(lab, 'ndt_report')).toEqual([])
  })

  it('what a person opened stays with the company they had then', async () => {
    await add([made('weld', 'then', { party: A, created: MAIN })])
    expect(await keys(as('third_party', INSPECTOR), 'weld')).toEqual([])
    expect(await keys(as('third_party', MAIN), 'weld')).toEqual(['then'])
  })
})

describe('work given to an inspection company (38, 39)', () => {
  const inspector = (name: PartyName = INSPECTOR): Access => as('third_party', name)
  /** The keys of every type of which the person is given a record. */
  const opened = async (who: Access): Promise<Record<string, string[]>> => {
    const all: [string, string[]][] = []
    for (const type of compiled.types.keys()) all.push([type, await keys(who, type)])
    return Object.fromEntries(all.filter(([, found]) => found.length > 0))
  }

  type End = readonly [from: string, field: string, to: string]
  /** The work and one record of each type around it, all of another company and opened by the main contractor. */
  async function job(
    name: string,
    types: string,
    ends: readonly End[],
  ): Promise<(type: string) => TestRecord> {
    const all = new Map(
      types.split(' ').map((type) => [type, made(type, `${name}:${type}`, { party: B })]),
    )
    const of = (type: string): TestRecord => all.get(type) as TestRecord
    const links = ends.map(([from, field, to]) => link(of(from), field, of(to)))
    await add([...all.values()], links)
    return of
  }
  const WELD = 'weld wps pqr welder qualification ndt_report isometric'
  const weldJob = (name: string): ReturnType<typeof job> =>
    job(name, `${WELD} ndt_request line spool`, [
      ['weld', 'wps', 'wps'],
      ['wps', 'pqrs', 'pqr'],
      ['weld', 'welders', 'welder'],
      ['qualification', 'welder', 'welder'],
      ['ndt_report', 'welds', 'weld'],
      ['ndt_request', 'welds', 'weld'],
      ['weld', 'iso', 'isometric'],
      ['isometric', 'line', 'line'],
      ['weld', 'spool', 'spool'],
    ])
  const TEST = 'wpqt_request wps pqr welder qualification wpqt_result wpqt_coupon'
  const testJob = (name: string): ReturnType<typeof job> =>
    job(name, TEST, [
      ['wpqt_request', 'wps', 'wps'],
      ['wpqt_request', 'welder', 'welder'],
      ['wps', 'pqrs', 'pqr'],
      ['qualification', 'wpqt_request', 'wpqt_request'],
      ['wpqt_result', 'request', 'wpqt_request'],
      ['wpqt_coupon', 'request', 'wpqt_request'],
    ])
  const packageJob = (name: string): ReturnType<typeof job> =>
    job(name, 'test_package weld tp_document', [
      ['weld', 'test_package', 'test_package'],
      ['tp_document', 'test_package', 'test_package'],
    ])

  // the table of §7 row by row; what is not named stays closed: the request, the line, the spool, the welds of a package
  it.each([
    ['a weld', weldJob, WELD],
    ['a welder test', testJob, TEST],
    ['a test package', packageJob, 'test_package'],
  ])('%s opens with what belongs to it and nothing of another one', async (_name, make, types) => {
    const [given] = [await make('given'), await make('other')]
    const work = given(types.split(' ')[0] ?? '')
    const expected = Object.fromEntries(types.split(' ').map((t) => [t, [`given:${t}`]]))
    expect(await opened(inspector())).toEqual({})
    await give([work, INSPECTOR])
    expect(await opened(inspector())).toEqual(expected)
    expect(await everything(inspector())).not.toContain('<other')
    // to nobody else
    expect(await opened(inspector(NDT))).toEqual({})
    expect(await opened(as('ndt_contractor', INSPECTOR))).toEqual({})
    await end(work, INSPECTOR)
    expect(await opened(inspector())).toEqual({})
    await give([work, INSPECTOR])
    expect(await opened(inspector())).toEqual(expected)
  })

  it('there is no third step: what hangs on the same WPS, welder, report or isometric stays closed', async () => {
    const [given, other] = [await weldJob('given'), await weldJob('other')]
    const result = { through: { result: 'REJ-OF-OTHER' } }
    await add(
      [],
      [
        link(other('weld'), 'wps', given('wps'), { position: 1 }),
        link(other('weld'), 'welders', given('welder'), { position: 1 }),
        link(given('ndt_report'), 'welds', other('weld'), { position: 1, ...result }),
        link(other('wps'), 'pqrs', given('pqr'), { position: 1 }),
        link(other('weld'), 'iso', given('isometric'), { position: 1 }),
      ],
    )
    await give([given('weld'), INSPECTOR])
    expect(Object.keys(await opened(inspector())).sort()).toEqual(WELD.split(' ').sort())
    expect(await everything(inspector())).not.toMatch(/<other|REJ-OF-OTHER/u)
    const report = await one(inspector(), 'ndt_report', 'given:ndt_report')
    expect(cell(report, 'welds')).toMatchObject({ hasHidden: true })
    // its file is open: decision 65
    expect(report.closed).toEqual([])
  })

  it('of the welder only the counted fields: totals of other work and the papers are closed', async () => {
    const given = await weldJob('given')
    await give([given('weld'), INSPECTOR])
    const { values } = await one(inspector(), 'welder', 'given:welder')
    const listed = 'welder_no name status qualified_wps next_qualification_expiry days_to_expiry'
    const always = ['company', ...(compiled.types.get('welder')?.key ?? [])]
    expect(Object.keys(values).sort()).toEqual(
      [...new Set([...always, ...listed.split(' '), 'valid_qualifications'])].sort(),
    )
  })

  it('what two jobs share stays open until the second one ends', async () => {
    const [first, second] = [await weldJob('first'), await weldJob('second')]
    const [wps, welder] = [first('wps'), first('welder')]
    await add([], [link(second('weld'), 'wps', wps), link(second('weld'), 'welders', welder)])
    await give([first('weld'), INSPECTOR], [second('weld'), INSPECTOR])
    await end(first('weld'), INSPECTOR)
    expect(await keys(inspector(), 'weld')).toEqual(['second:weld'])
    expect(await keys(inspector(), 'ndt_report')).toEqual(['second:ndt_report'])
    for (const type of ['wps', 'pqr', 'welder', 'qualification'])
      expect(await keys(inspector(), type), type).toEqual([`first:${type}`, `second:${type}`])
    await end(second('weld'), INSPECTOR)
    expect(await opened(inspector())).toEqual({})
  })

  it('what the company opened itself stays when the work ends', async () => {
    const given = await weldJob('given')
    const [ncr, punch] = [
      made('ncr', 'ncr', { party: A, created: INSPECTOR }),
      made('punch_item', 'punch', { party: A, created: INSPECTOR }),
    ]
    await add([ncr, punch])
    await give([given('weld'), INSPECTOR])
    await end(given('weld'), INSPECTOR)
    expect(await opened(inspector())).toEqual({ ncr: ['ncr'], punch_item: ['punch'] })
  })

  it('one record given to two companies is open to both, and closes to one of them alone', async () => {
    const weld = made('weld', 'w', { party: A })
    await add([weld])
    await give([weld, INSPECTOR], [weld, NDT2])
    expect(await keys(inspector(), 'weld')).toEqual(['w'])
    expect(await keys(inspector(NDT2), 'weld')).toEqual(['w'])
    await end(weld, INSPECTOR)
    expect(await keys(inspector(), 'weld')).toEqual([])
    expect(await keys(inspector(NDT2), 'weld')).toEqual(['w'])
  })

  it('a filled party field or a point of an inspection plan gives no work', async () => {
    const weld = made('weld', 'w', { party: A })
    const test = made('wpqt_request', 'test', { party: A, second: INSPECTOR })
    await add([weld, test])
    const { accountId, projectId, userId } = world()
    await run(
      `with step as (
         insert into step_instance (account_id, project_id, record_id, workflow, step, submitted_by, created_by)
         values ($1, $2, $3, 'any', 'any', $4, $4) returning id)
       insert into step_point (account_id, project_id, step_instance_id, party_id, point_type, created_by)
       select $1, $2, step.id, $5, 'hold', $4 from step`,
      [accountId, projectId, weld.id, userId, idOf(INSPECTOR)],
    )
    expect(await opened(inspector())).toEqual({})
    // being the second party stands in the way of nothing either
    await give([test, INSPECTOR])
    expect(await opened(inspector())).toEqual({ wpqt_request: ['test'] })
  })

  it('of a company with two jobs each person sees the one of their role', async () => {
    const [sent, given, both] = [
      made('weld', 'sent', { party: A }),
      made('weld', 'given', { party: B }),
      made('weld', 'both', { party: B }),
    ] as const
    const request = made('ndt_request', 'request', { party: A, second: NDT })
    const rival = made('ndt_report', 'rival', { party: NDT2 })
    const [forNdt, toInspect] = [
      made('wpqt_request', 'for-ndt', { party: A, second: NDT }),
      made('wpqt_request', 'to-inspect', { party: A }),
    ]
    await add(
      [sent, given, both, request, rival, forNdt, toInspect],
      [
        link(request, 'welds', sent),
        link(request, 'welds', both, { position: 1 }),
        ...[sent, given, both].map((weld, position) => link(rival, 'welds', weld, { position })),
      ],
    )
    await give([given, NDT], [both, NDT], [toInspect, NDT])
    const seen = async (...roles: string[]): Promise<string[][]> => {
      const who = withRoles(roles, NDT)
      return [
        await keys(who, 'weld'),
        await keys(who, 'wpqt_request'),
        await keys(who, 'ndt_report'),
      ]
    }
    // work given by mistake to a company as its NDT does not open the report of a rival to that role
    expect(await seen('ndt_contractor')).toEqual([['both', 'sent'], ['for-ndt'], []])
    expect(await seen('third_party')).toEqual([['both', 'given'], ['to-inspect'], ['rival']])
    expect(await seen('ndt_contractor', 'third_party')).toEqual([
      ['both', 'given', 'sent'],
      ['for-ndt', 'to-inspect'],
      ['rival'],
    ])
  })
})

describe('a value read through a link (§9)', () => {
  it('a number that is not seen cannot be found by filtering or sorting', async () => {
    const wps = [
      made('wps', 'A-01', { party: B }),
      made('wps', 'M-02', { party: MAIN }),
      made('wps', 'Z-03', { party: A }),
    ]
    const welds = ['w1', 'w2', 'w3', 'w4'].map((key) => made('weld', key, { party: A }))
    await add(
      [...wps, ...welds],
      wps.map((to, i) => link(welds[i] as TestRecord, 'wps', to)),
    )
    const ask = (
      who: Access,
      how: Parameters<typeof askList>[4],
    ): Promise<readonly string[] | null> =>
      inScope((tx, at) => askList(tx, at, who, ['weld', 'wps'], how))
    const [a, boss] = [subcontractor(A), as('qc_engineer', null)]
    for (const start of ['<', '<A', '<A-0', '<A-01'])
      expect((await ask(a, { startsWith: start }))?.includes('<w1>'), start).toBe(false)
    expect(await ask(a, { is: '<A-01>' })).toEqual([])
    expect(await ask(a, { is: '<M-02>' })).toEqual(['<w2>'])
    // the weld whose WPS is hidden stands where the one without any does
    expect(await ask(a, { empty: true })).toEqual(['<w1>', '<w4>'])
    expect(await ask(a, { sorted: true })).toEqual(['<w2>', '<w3>', '<w1>', '<w4>'])
    expect(await ask(boss, { is: '<A-01>' })).toEqual(['<w1>'])
    expect(await ask(boss, { sorted: true })).toEqual(['<w1>', '<w2>', '<w3>', '<w4>'])
  })
})
