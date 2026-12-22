// The ready packages with the party access of tools/fixtures/access_example.json, on made-up records (decision 0014,
// "Testler": NDT raporu, WPS, İzometri, İki işi yapan firma, Bağdan geçen değer). Every value of a record names the
// record and the field it is of, so one that reaches somebody who may not see it is recognized wherever it turns up.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess } from '../../src/index.ts'
import type { Access, LinkCell, ProjectedRecord } from '../../src/index.ts'
import { person, readRealDefinition } from '../support.ts'
import { askList, readRecords } from './reader.ts'
import { link, openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestLink, TestRecord, World } from './world.ts'

const compiled = compileAccess(readRealDefinition({ example: true }))

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

const [MAIN, MAIN2, A, B, NDT, NDT2, INSPECTOR] = Array.from({ length: 7 }, () => 'party').map(
  (name, i) => `${name}-${String(i)}`,
) as [string, string, string, string, string, string, string]

/** Ids of the parties of the project of one test; an id belongs to one project. */
let party: ReadonlyMap<string, string>
let world: World
const idOf = (name: string): string => party.get(name) ?? ''

beforeEach(async () => {
  party = new Map([MAIN, MAIN2, A, B, NDT, NDT2, INSPECTOR].map((name) => [name, randomUUID()]))
  const kindOf = (name: string): string => {
    if (name === MAIN || name === MAIN2) return 'main_contractor'
    return name === A || name === B ? 'subcontractor' : 'third_party'
  }
  world = await db.project([...party].map(([name, id]) => ({ id, kind: kindOf(name) })))
})

const as = (role: string, name: string | null): Access =>
  effectiveAccess(compiled, person([role], { partyId: name === null ? null : idOf(name) }))
const subcontractor = (name: string): Access => as('subcon_quality', name)

/** A record whose fields all carry a mark of their own; `party`, `second` and `created` are names of parties. */
function made(
  type: string,
  key: string,
  parties: { party?: string; second?: string; created?: string } = {},
): TestRecord {
  const fields = [...(compiled.types.get(type)?.fields ?? [])]
  const plain = fields.filter(([, { kind }]) => kind === 'value')
  const data = Object.fromEntries(plain.map(([name]) => [name, `<${key}:${name}>`]))
  const id = (name: string | undefined): string | null => (name === undefined ? null : idOf(name))
  return record(type, {
    ...{ key: `<${key}>`, data, party: id(parties.party), second: id(parties.second) },
    created: id(parties.created ?? MAIN),
  })
}

const read = (who: Access, type: string): Promise<readonly ProjectedRecord[]> =>
  db.inScope(world, (tx) => readRecords(tx, world, who, type))
const keys = async (who: Access, type: string): Promise<string[]> =>
  (await read(who, type)).map(({ key }) => key.slice(1, -1))
const one = async (who: Access, type: string, key: string): Promise<ProjectedRecord> => {
  const found = (await read(who, type)).find((r) => r.key === `<${key}>`)
  if (found === undefined) throw new Error(`${key} is not seen`)
  return found
}
const cell = (r: ProjectedRecord, field: string): LinkCell => r.values[field] as LinkCell
const keysIn = (r: ProjectedRecord, field: string): string[] =>
  cell(r, field).items.map(({ key }) => key.slice(1, -1))

/** Everything the person is given of any type, as text. */
const everything = async (who: Access): Promise<string> => {
  const all: unknown[] = []
  for (const type of compiled.types.keys()) all.push(await read(who, type))
  return JSON.stringify(all)
}

describe('an NDT report and the subcontractors (43)', () => {
  const FILE = 'report_file'
  interface Reports {
    readonly records: Record<'a1' | 'a2' | 'b1' | 'onlyA' | 'mixed' | 'onlyB' | 'empty', TestRecord>
    readonly links: Record<'a1' | 'a2' | 'mixedA' | 'mixedB' | 'b1', TestLink>
  }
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
    const links = {
      a1: link(onlyA, 'welds', a1, { through: { result: 'acc-a1' } }),
      a2: link(onlyA, 'welds', a2, { position: 1 }),
      mixedA: link(mixed, 'welds', a1, { through: { result: 'acc-mixed' } }),
      mixedB: link(mixed, 'welds', b1, { position: 1, through: { result: 'REJ-OF-B' } }),
      b1: link(onlyB, 'welds', b1),
    }
    await db.add(world, Object.values(records), Object.values(links))
    return { records, links }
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
    const writer = as('ndt_contractor', NDT)
    expect(await keys(writer, 'ndt_report')).toEqual(['empty', 'mixed', 'onlyA'])
    for (const who of [writer, as('qc_engineer', null)])
      expect(await fileOf(who, 'mixed')).toBe('open')
  })

  it('a weld that changes hands, is deleted or leaves the report changes the answer at once', async () => {
    const { records } = await reports()
    const run = (text: string, ...values: unknown[]): Promise<unknown> =>
      db.owner.query(text, values)
    const { a2, b1, onlyA, mixed } = records
    // a2 goes to B: the report of A is mixed now, for both
    await run('update record set party_id = $2 where id = $1', a2.id, idOf(B))
    expect(await fileOf(subcontractor(A), 'onlyA')).toBe('closed')
    expect(await fileOf(subcontractor(B), 'onlyA')).toBe('closed')
    // a deleted weld opens the report to nobody and still stands in the file
    await run(
      'update record set deleted_at = now(), deleted_by = $2 where id = $1',
      a2.id,
      world.userId,
    )
    expect(await keys(subcontractor(B), 'ndt_report')).toEqual(['mixed', 'onlyB'])
    expect(await fileOf(subcontractor(A), 'onlyA')).toBe('closed')
    // taken out of the report it no longer counts
    const unlink =
      'update record_link set deleted_at = now(), deleted_by = $3 where from_id = $1 and to_id = $2'
    await run(unlink, onlyA.id, a2.id, world.userId)
    expect(await fileOf(subcontractor(A), 'onlyA')).toBe('open')
    await run(unlink, mixed.id, b1.id, world.userId)
    expect(await keys(subcontractor(B), 'ndt_report')).toEqual(['onlyB'])
    expect(await fileOf(subcontractor(A), 'mixed')).toBe('open')
  })

  it('nothing is reached through a report: not the other weld, its request or its WPS', async () => {
    const { records } = await reports()
    const wps = made('wps', 'wpsB', { party: B })
    const request = made('ndt_request', 'requestB', { party: B, second: NDT })
    await db.add(
      world,
      [wps, request],
      [
        link(records.b1, 'wps', wps),
        link(request, 'welds', records.b1),
        link(records.mixed, 'request', request),
      ],
    )
    const who = subcontractor(A)
    for (const type of ['weld', 'ndt_request', 'wps'])
      expect(
        (await keys(who, type)).filter((k) => /B|b1/u.test(k)),
        type,
      ).toEqual([])
    const mixed = await one(who, 'ndt_report', 'mixed')
    expect(cell(mixed, 'request')).toEqual({ items: [], hasHidden: true })
    expect(await everything(who)).not.toMatch(/<wpsB|<requestB|<b1/u)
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
    await db.add(
      world,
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
    await db.add(
      world,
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
    await db.owner.query('update record set party_id = $2 where id = $1', [ofA.id, idOf(B)])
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
    await db.add(
      world,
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
    await db.owner.query('update record set party_id = $2 where id = $1', [given[0]?.id, idOf(B)])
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
    await db.add(
      world,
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
    await db.add(
      world,
      [sent, opened, request, test, report],
      [
        link(request, 'welds', sent),
        link(report, 'welds', sent),
        link(report, 'welds', opened, { position: 1 }),
      ],
    )
    const lab = as('ndt_contractor', NDT)
    expect([await keys(lab, 'weld'), await keys(lab, 'wpqt_request')]).toEqual([['sent'], ['test']])
    // assignments come with part 4-3b: until then only what the company owns or opened
    const inspector = as('third_party', NDT)
    expect(await keys(inspector, 'weld')).toEqual(['opened'])
    expect(await keys(inspector, 'wpqt_request')).toEqual([])
    expect(await keys(inspector, 'ndt_report')).toEqual([])
    // the report of a rival is open to neither
    expect(await keys(lab, 'ndt_report')).toEqual([])
  })

  it('what a person opened stays with the company they had then', async () => {
    await db.add(world, [made('weld', 'then', { party: A, created: MAIN })])
    expect(await keys(as('third_party', INSPECTOR), 'weld')).toEqual([])
    expect(await keys(as('third_party', MAIN), 'weld')).toEqual(['then'])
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
    await db.add(
      world,
      [...wps, ...welds],
      wps.map((to, i) => link(welds[i] as TestRecord, 'wps', to)),
    )
    const ask = (
      who: Access,
      how: Parameters<typeof askList>[4],
    ): Promise<readonly string[] | null> =>
      db.inScope(world, (tx) => askList(tx, world, who, ['weld', 'wps'], how))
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
