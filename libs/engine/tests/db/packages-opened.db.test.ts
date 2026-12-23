// What decision 0020 opened to the narrow roles of the ready packages, and what stays closed beside it (§1 to §7). The
// sentences are those of the decision; the rows are read as the record functions will read them.
import { sql } from '@qualitek/db/query'
import { describe, expect, it } from 'vitest'
import {
  checkRecordAction,
  checkStep,
  checkUpdate,
  recordParties,
  rowFilter,
} from '../../src/index.ts'
import type { Access, RecordGrant, WriteAction, WriteTarget } from '../../src/index.ts'
import { writeGrant } from '../support.ts'
import { cell, keysIn, packagesWorld } from './packages-world.ts'
import type { PartyName } from './packages-world.ts'
import { askList } from './reader.ts'
import { link, rowsOf } from './world.ts'
import type { TestRecord } from './world.ts'

const project = packagesWorld()
const { add, as, end, everything, give, keys, made, one, remove, toParty, unlink } = project
const sub = (name: PartyName): Access => as('subcon_quality', name)
const inspector = (name: PartyName = 'INSPECTOR'): Access => as('third_party', name)
const boss = (): Access => as('qc_engineer', null)

interface Found<A extends WriteAction> {
  readonly grant: RecordGrant<A>
  readonly target: WriteTarget<A>
}

/** The record as a write finds it: its marks and its parties, read in one statement after the lock. */
async function found<A extends WriteAction>(
  who: Access,
  r: TestRecord,
  action: A,
): Promise<Found<A>> {
  const read = who.record(r.type, 'read')
  const grant = writeGrant(who, r.type, action)
  if (read === null || grant === null) throw new Error(`${action} ${r.type}: no grant`)
  return project.inScope(async (tx, world) => {
    const [rows, parties] = [rowFilter(read, world), recordParties(grant, world)]
    const [row] = await rowsOf<{ marks: unknown; parties: unknown }>(
      tx,
      sql`select ${rows.marks('r')} as marks, ${parties.parties('r')} as parties
            from record r where r.id = ${r.id}::uuid`,
    )
    const target = {
      marks: rows.marksOf(row?.marks, r.id),
      parties: parties.partiesOf(row?.parties, r.id),
    }
    return { grant, target }
  })
}

const update = async (who: Access, r: TestRecord, field: string): Promise<string> => {
  const { target } = await found(who, r, 'update')
  const answer = checkUpdate(who, r.type, target, { [field]: 'x' })
  return answer.ok ? 'ok' : answer.code
}
const step = async (who: Access, r: TestRecord, duty: readonly string[]): Promise<string> => {
  const { grant, target } = await found(who, r, 'step')
  const answer = checkStep(who, grant, duty, target)
  return answer.ok ? 'ok' : answer.code
}
/** Filtering or sorting a list by a path; null: an unknown field for this person. */
const ask = (
  who: Access,
  type: string,
  path: string,
  how: Parameters<typeof askList>[4],
): Promise<readonly string[] | null> =>
  project.inScope((tx, world) => askList(tx, world, who, [type, path], how))

type Named<K extends string> = Readonly<Record<K, TestRecord>>

describe('the file of an NDT report (61; §1)', () => {
  type Reports = Named<'a' | 'b' | 'mixed' | 'onlyB'>
  const marked = (name: string): object => ({
    through: Object.fromEntries(
      ['result', 'defect_type', 'film_no'].map((f) => [f, `<${name}-${f}>`]),
    ),
  })
  async function reports(round = ''): Promise<Reports> {
    const all = {
      a: made('weld', `a${round}`, { party: 'A' }),
      b: made('weld', `b${round}`, { party: 'B' }),
      mixed: made('ndt_report', `mixed${round}`, { party: 'NDT' }),
      onlyB: made('ndt_report', `onlyB${round}`, { party: 'NDT' }),
    }
    await add(Object.values(all), [
      link(all.mixed, 'welds', all.a, marked('a-in-mixed')),
      link(all.mixed, 'welds', all.b, { position: 1, ...marked('b-in-mixed') }),
      link(all.onlyB, 'welds', all.b, marked('b-alone')),
    ])
    return all
  }
  /** The reports the person sees; each with its file. */
  const opened = async (who: Access): Promise<string[]> => {
    const seen = await project.read(who, 'ndt_report')
    for (const r of seen) expect([r.closed, 'report_file' in r.values]).toEqual([[], true])
    return seen.map(({ key }) => key.slice(1, -1))
  }

  it('is open to every subcontractor with a weld in it; the other welds and results are not there', async () => {
    const { b } = await reports()
    expect(await opened(sub('A'))).toEqual(['mixed'])
    expect(await opened(sub('B'))).toEqual(['mixed', 'onlyB'])
    expect(await opened(sub('C'))).toEqual([])
    const all = await everything(sub('A'))
    for (const secret of [b.id, '<b>', '<b:', '<b-in-mixed', '<b-alone', '<onlyB'])
      expect(all, secret).not.toContain(secret)
    for (const own of ['result', 'defect_type', 'film_no'])
      expect(all).toContain(`<a-in-mixed-${own}>`)
    const mixed = await one(sub('A'), 'ndt_report', 'mixed')
    expect(keysIn(mixed, 'welds')).toEqual(['a'])
    expect(cell(mixed, 'welds').hasHidden).toBe(true)
  })

  it.each([
    ['is taken out of the report', ({ mixed, a }: Reports) => unlink(mixed, a)],
    ['is deleted', ({ a }: Reports) => remove(a)],
    ['goes to another company', ({ a }: Reports) => toParty(a, 'C')],
  ])('closes when the last weld of the company %s', async (_how, lose) => {
    const all = await reports()
    expect(await opened(sub('A'))).toEqual(['mixed'])
    await lose(all)
    expect(await opened(sub('A'))).toEqual([])
    expect(await everything(sub('A'))).not.toContain('<mixed')
  })

  it('gives no right to change it, and nothing behind it', async () => {
    const { b, mixed } = await reports()
    const wps = made('wps', 'wpsB', { party: 'B' })
    const request = made('ndt_request', 'requestB', { party: 'B', second: 'NDT' })
    await add(
      [wps, request],
      [link(b, 'wps', wps), link(request, 'welds', b), link(mixed, 'request', request)],
    )
    for (const action of ['update', 'export', 'delete'] as const)
      expect(sub('A').record('ndt_report', action), action).toBeNull()
    expect(cell(await one(sub('A'), 'ndt_report', 'mixed'), 'request')).toEqual({
      items: [],
      hasHidden: true,
    })
    expect(await everything(sub('A'))).not.toMatch(/<wpsB|<requestB|<b[:>]/u)
    // nor can the weld of the other be asked for through the report
    for (const [path, value] of [
      ['welds', '<b>'],
      ['welds.weld_no', '<b:weld_no>'],
      ['welds.weld_date', '<b:weld_date>'],
    ] as const) {
      expect(await ask(sub('A'), 'ndt_report', path, { is: value }), path).toEqual([])
      expect(await ask(boss(), 'ndt_report', path, { is: value }), path).toHaveLength(2)
    }
  })
})

describe('WPS of the same number (62; §2)', () => {
  it('of another subcontractor is not there: in no cell, no choice and no search', async () => {
    const numbered = (key: string, party: PartyName): TestRecord => {
      const r = made('wps', key, { party })
      return { ...r, data: { ...r.data, wps_no: 'WPS-001' } }
    }
    const [ofA, ofB] = [numbered('wps-A', 'A'), numbered('wps-B', 'B')]
    const main = numbered('wps-main', 'MAIN')
    const weld = made('weld', 'w', { party: 'B' })
    await add([ofA, ofB, main, weld], [link(weld, 'wps', ofA)])
    expect(await keys(sub('B'), 'wps')).toEqual(['wps-B', 'wps-main'])
    const number = { is: 'WPS-001' }
    expect(await ask(sub('B'), 'wps', 'wps_no', number)).toEqual(['<wps-B>', '<wps-main>'])
    expect(await ask(boss(), 'wps', 'wps_no', number)).toHaveLength(3)
    // the weld came with the document of the company before: closed, and not found by its number
    expect(cell(await one(sub('B'), 'weld', 'w'), 'wps')).toEqual({ items: [], hasHidden: true })
    expect(await ask(sub('B'), 'weld', 'wps.wps_no', number)).toEqual([])
    expect(await ask(boss(), 'weld', 'wps.wps_no', number)).toEqual(['<w>'])
    expect(await everything(sub('B'))).not.toContain('<wps-A')
  })
})

describe('a spool on an isometric given for erection (64; §4)', () => {
  const CLOSED = [
    ...['weld_count', 'test_package', 'created_at', 'created_by', 'updated_at', 'updated_by'],
  ].sort()

  async function shop(): Promise<Named<'erected'>> {
    const all = {
      erected: made('isometric', 'erected', { party: 'B', second: 'A' }),
      fabricated: made('isometric', 'fabricated', { party: 'A', second: 'B' }),
      others: made('isometric', 'others', { party: 'B', second: 'C' }),
      theirs: made('spool', 'theirs', { party: 'B' }),
      allOurs: made('spool', 'allOurs', { party: 'B' }),
      bare: made('spool', 'bare', { party: 'B' }),
      own: made('spool', 'own', { party: 'A' }),
      onFabricated: made('spool', 'onFabricated', { party: 'B' }),
      onOthers: made('spool', 'onOthers', { party: 'B' }),
      weldB: made('weld', 'weldB', { party: 'B' }),
      weldA: made('weld', 'weldA', { party: 'A' }),
      weldOfOwn: made('weld', 'weldOfOwn', { party: 'B' }),
      welderB: made('welder', 'welderB', { party: 'B' }),
    }
    await add(Object.values(all), [
      ...[all.theirs, all.allOurs, all.bare, all.own].map((s) => link(s, 'iso', all.erected)),
      link(all.onFabricated, 'iso', all.fabricated),
      link(all.onOthers, 'iso', all.others),
      link(all.weldB, 'spool', all.theirs),
      link(all.weldA, 'spool', all.allOurs),
      link(all.weldOfOwn, 'spool', all.own),
      link(all.weldB, 'welders', all.welderB),
    ])
    return all
  }

  it('is seen with its number, its company and how much is done; six fields are closed', async () => {
    await shop()
    expect(await keys(sub('A'), 'spool')).toEqual(['allOurs', 'bare', 'own', 'theirs'])
    const theirs = await one(sub('A'), 'spool', 'theirs')
    expect(theirs.closed.toSorted()).toEqual(CLOSED)
    expect(Object.keys(theirs.values).sort()).toEqual(
      ['company', 'fabrication_percent', 'iso', 'spool_no'].sort(),
    )
    // no weld yet: whose they will be is not known
    expect((await one(sub('A'), 'spool', 'bare')).closed.toSorted()).toEqual(CLOSED)
    // every weld on it is its own, or the spool is
    for (const open of ['allOurs', 'own'])
      expect((await one(sub('A'), 'spool', open)).closed, open).toEqual([])
  })

  it('opens nothing of the welds on it', async () => {
    await shop()
    expect(await keys(sub('A'), 'weld')).toEqual(['weldA'])
    expect(await everything(sub('A'))).not.toMatch(
      /<weldB|<weldOfOwn|<welderB|<theirs:(weld_count|created|updated|test_package)/u,
    )
  })

  it('is closed on an isometric given for fabrication only, and on one given to others', async () => {
    const { erected } = await shop()
    const seen = await keys(sub('A'), 'spool')
    expect(seen).not.toContain('onFabricated')
    expect(seen).not.toContain('onOthers')
    // the company that erects changes: closed at once to one, open to the other
    await toParty(erected, 'C', 'second_party_id')
    expect(await keys(sub('A'), 'spool')).toEqual(['own'])
    expect(await keys(sub('C'), 'spool')).toEqual(['allOurs', 'bare', 'onOthers', 'own', 'theirs'])
  })

  it('cannot be asked by a closed field, from the spool or from a weld', async () => {
    await shop()
    for (const field of CLOSED)
      for (const how of [{ empty: true }, { sorted: true }, { is: 'x' }] as const) {
        expect(await ask(sub('A'), 'spool', field, how), field).toBeNull()
        expect(await ask(sub('A'), 'weld', `spool.${field}`, how), `weld ${field}`).toBeNull()
      }
    const number = { is: '<allOurs:spool_no>' }
    expect(await ask(sub('A'), 'weld', 'spool.spool_no', number)).toEqual(['<weldA>'])
  })
})

describe('what comes with a weld given to an inspection company (65; §5)', () => {
  type Given = Named<'first' | 'second' | 'pack'>
  async function given(): Promise<Given> {
    const all = {
      iso: made('isometric', 'iso', { party: 'A', second: 'B' }),
      other: made('isometric', 'other', { party: 'A' }),
      first: made('weld', 'first', { party: 'A' }),
      second: made('weld', 'second', { party: 'A' }),
      beside: made('weld', 'beside', { party: 'B' }),
      elsewhere: made('weld', 'elsewhere', { party: 'B' }),
      report: made('ndt_report', 'report', { party: 'NDT2' }),
      rival: made('ndt_report', 'rival', { party: 'NDT2' }),
      pack: made('test_package', 'pack', { party: 'A' }),
      paper: made('tp_document', 'paper'),
      line: made('line', 'line'),
      spool: made('spool', 'spool', { party: 'A' }),
      draft: made('iso_weld_draft', 'draft'),
    }
    await add(Object.values(all), [
      ...[all.first, all.second, all.beside].map((w) => link(w, 'iso', all.iso)),
      link(all.elsewhere, 'iso', all.other),
      ...[all.first, all.beside].map((w, position) =>
        link(all.report, 'welds', w, { position, through: { result: `${w.key}-result` } }),
      ),
      link(all.rival, 'welds', all.elsewhere),
      ...[all.first, all.elsewhere].map((w) => link(w, 'test_package', all.pack)),
      link(all.paper, 'test_package', all.pack),
      link(all.iso, 'line', all.line),
      link(all.first, 'spool', all.spool),
      link(all.draft, 'isometric', all.iso),
    ])
    return all
  }

  it('is its isometric with the drawing and the report with its file; not the weld beside it', async () => {
    const { first } = await given()
    await give([first, 'INSPECTOR'])
    expect(await keys(inspector(), 'isometric')).toEqual(['iso'])
    const iso = await one(inspector(), 'isometric', 'iso')
    // the number and the two companies are always seen; no count, no state, nobody who uploaded it
    expect(Object.keys(iso.values).sort()).toEqual(
      [
        ...['iso_no', 'fabrication_company', 'erection_company'],
        ...['drawing', 'revision', 'area', 'fluid_code', 'piping_class', 'size_inch'],
      ].sort(),
    )
    expect(await keys(inspector(), 'weld')).toEqual(['first'])
    const report = await one(inspector(), 'ndt_report', 'report')
    expect([report.closed, 'report_file' in report.values]).toEqual([[], true])
    expect(cell(report, 'welds').hasHidden).toBe(true)
    expect(keysIn(report, 'welds')).toEqual(['first'])
    expect(await everything(inspector())).not.toMatch(
      /<beside|<elsewhere|<rival|<other[:>]|<line|<spool|<draft|<pack|<paper/u,
    )
    for (const path of ['weld_count', 'iso_status', 'uploaded_by', 'draft_count', 'iso_state'])
      expect(await ask(inspector(), 'isometric', path, { empty: true }), path).toBeNull()
    expect(await ask(inspector(), 'weld', 'iso.weld_count', { sorted: true })).toBeNull()
    expect(await ask(inspector(), 'weld', 'iso.revision', { is: '<iso:revision>' })).toEqual([
      '<first>',
    ])
  })

  it('closes when the work ends, unless a second weld on the same isometric is still given', async () => {
    const { first, second } = await given()
    await give([first, 'INSPECTOR'], [second, 'INSPECTOR'])
    await end(first, 'INSPECTOR')
    expect(await keys(inspector(), 'isometric')).toEqual(['iso'])
    expect(await keys(inspector(), 'ndt_report')).toEqual([])
    await end(second, 'INSPECTOR')
    expect(await keys(inspector(), 'isometric')).toEqual([])
  })

  it('does not come with a test package: the way starts at the weld', async () => {
    const { pack } = await given()
    await give([pack, 'INSPECTOR'])
    expect(await keys(inspector(), 'test_package')).toEqual(['pack'])
    for (const type of ['isometric', 'ndt_report', 'weld', 'tp_document'])
      expect(await keys(inspector(), type), type).toEqual([])
  })

  it('is not open to the NDT role of the same company, nor to a subcontractor given work', async () => {
    const { first } = await given()
    await give([first, 'NDT'], [first, 'C'])
    expect(await keys(inspector('NDT'), 'isometric')).toEqual(['iso'])
    expect(await keys(as('ndt_contractor', 'NDT'), 'isometric')).toEqual([])
    expect(await keys(sub('C'), 'isometric')).toEqual([])
    const both = project.withRoles(['ndt_contractor', 'third_party'], 'NDT')
    expect(await keys(both, 'isometric')).toEqual(['iso'])
    // a weld of its own on an isometric that was given to somebody else opens it to no subcontractor
    expect(await keys(sub('B'), 'weld')).toContain('elsewhere')
    expect(await keys(sub('B'), 'isometric')).toEqual(['iso'])
  })
})

describe('the test package of a subcontractor (66; §6)', () => {
  type Packs = Named<'pack' | 'rival' | 'mine' | 'open' | 'inRival'>
  async function packs(): Promise<Packs> {
    const all = {
      pack: made('test_package', 'pack', { party: 'A' }),
      rival: made('test_package', 'rival', { party: 'B' }),
      doc: made('tp_document', 'doc'),
      rivalDoc: made('tp_document', 'rivalDoc'),
      mine: made('punch_item', 'mine', { party: 'A' }),
      open: made('punch_item', 'open', { party: 'B' }),
      closed: made('punch_item', 'closed', { party: 'B' }),
      inRival: made('punch_item', 'inRival', { party: 'C' }),
      weldA: made('weld', 'weldA', { party: 'A' }),
      weldB: made('weld', 'weldB', { party: 'B' }),
      weldInRival: made('weld', 'weldInRival', { party: 'A' }),
      iso: made('isometric', 'isoB', { party: 'B' }),
      report: made('ndt_report', 'reportB', { party: 'NDT' }),
      staff: made('staff', 'staffB', { party: 'B' }),
    }
    await add(Object.values(all), [
      link(all.doc, 'test_package', all.pack),
      link(all.rivalDoc, 'test_package', all.rival),
      ...[all.mine, all.open, all.closed].map((p) => link(p, 'test_package', all.pack)),
      link(all.inRival, 'test_package', all.rival),
      ...[all.weldA, all.weldB].map((w) => link(w, 'test_package', all.pack)),
      link(all.weldInRival, 'test_package', all.rival),
      link(all.weldB, 'iso', all.iso),
      link(all.report, 'welds', all.weldB),
      ...['raised_by', 'responsible_person', 'closed_by'].map((f) =>
        link(all.closed, f, all.staff),
      ),
      link(all.closed, 'iso', all.iso),
    ])
    return all
  }

  it('opens all its documents and every punch in it, closed ones too', async () => {
    await packs()
    const doc = await one(sub('A'), 'tp_document', 'doc')
    expect(doc.closed).toEqual([])
    for (const file of ['generated_file', 'signed_file']) expect(doc.values).toHaveProperty(file)
    expect(await keys(sub('A'), 'punch_item')).toEqual(['closed', 'mine', 'open'])
    const { values } = await one(sub('A'), 'punch_item', 'closed')
    for (const field of [
      ...['description', 'category', 'responsible_party', 'photos', 'closure_photos'],
    ])
      expect(values, field).toHaveProperty(field)
  })

  it('but no weld, isometric or report of the others, and nobody of their staff', async () => {
    await packs()
    expect(await keys(sub('A'), 'weld')).toEqual(['weldA', 'weldInRival'])
    for (const type of ['isometric', 'ndt_report'])
      expect(await keys(sub('A'), type), type).toEqual([])
    const punch = await one(sub('A'), 'punch_item', 'closed')
    for (const field of ['raised_by', 'responsible_person', 'closed_by', 'iso'])
      expect(cell(punch, field), field).toEqual({ items: [], hasHidden: true })
    expect(await everything(sub('A'))).not.toMatch(/<weldB|<isoB|<reportB|<staffB/u)
    const name = { is: '<staffB>' }
    expect(await ask(sub('A'), 'punch_item', 'closed_by', name)).toEqual([])
    expect(await ask(boss(), 'punch_item', 'closed_by', name)).toEqual(['<closed>'])
  })

  it('is not open to who only has a weld in it', async () => {
    await packs()
    expect(await keys(sub('B'), 'test_package')).toEqual(['rival'])
    expect(await keys(sub('B'), 'tp_document')).toEqual(['rivalDoc'])
    // its own in the package of A, and all of its own package
    expect(await keys(sub('B'), 'punch_item')).toEqual(['closed', 'inRival', 'open'])
    expect(await everything(sub('B'))).not.toMatch(/<mine|<pack[:>]|<doc[:>]/u)
  })

  it('changes hands with the package', async () => {
    const { pack, rival } = await packs()
    await toParty(pack, 'B')
    await toParty(rival, 'A')
    expect(await keys(sub('A'), 'tp_document')).toEqual(['rivalDoc'])
    expect(await keys(sub('A'), 'punch_item')).toEqual(['inRival', 'mine'])
    expect(await keys(sub('B'), 'punch_item')).toEqual(['closed', 'mine', 'open'])
  })

  it('a punch of another company is read and not changed, sent to be closed or deleted (§7, 2)', async () => {
    const { mine, open, inRival } = await packs()
    expect(await update(sub('A'), mine, 'description')).toBe('ok')
    expect(await update(sub('A'), open, 'description')).toBe('forbidden')
    expect(await update(sub('A'), inRival, 'description')).toBe('not_found')
    // submit_roles of the step that closes a punch
    const duty = ['construction_engineer', 'subcon_quality']
    expect(await step(sub('A'), mine, duty)).toBe('ok')
    expect(await step(sub('A'), open, duty)).toBe('forbidden')
    expect(await step(sub('A'), inRival, duty)).toBe('not_found')
    expect(await step(sub('B'), open, duty)).toBe('ok')
    expect(await step(as('construction_engineer', null), open, duty)).toBe('ok')
    // the approval of the same step is not the subcontractor's
    expect(await step(sub('A'), mine, ['client_qc', 'client_commissioning'])).toBe('forbidden')
    expect(sub('A').record('punch_item', 'delete')).toBeNull()
    const manager = as('project_manager', null)
    const { target } = await found(manager, open, 'delete')
    expect(checkRecordAction(manager, 'punch_item', 'delete', target).ok).toBe(true)
  })
})

describe('a step and whose work the record is (§7, 2)', () => {
  const DUTY = ['qc_inspector', 'subcon_quality']

  it('a subcontractor named as the NDT company reads the weld of a rival and cannot send its step', async () => {
    const own = made('weld', 'own', { party: 'A' })
    const rival = made('weld', 'rival', { party: 'B' })
    const request = made('ndt_request', 'request', { party: 'MAIN', second: 'A' })
    await add(
      [own, rival, request],
      [link(request, 'welds', own), link(request, 'welds', rival, { position: 1 })],
    )
    expect(await keys(sub('A'), 'weld')).toEqual(['own', 'rival'])
    // with every field: the list of fields is that of the NDT role
    expect((await one(sub('A'), 'weld', 'rival')).values).toHaveProperty('weld_date')
    const asNdt = await one(as('ndt_contractor', 'A'), 'weld', 'rival')
    expect(asNdt.values).not.toHaveProperty('weld_date')
    expect(await update(sub('A'), own, 'weld_date')).toBe('ok')
    expect(await update(sub('A'), rival, 'weld_date')).toBe('forbidden')
    expect(await step(sub('A'), own, DUTY)).toBe('ok')
    expect(await step(sub('A'), rival, DUTY)).toBe('forbidden')
    await unlink(request, rival)
    expect(await keys(sub('A'), 'weld')).toEqual(['own'])
    expect(await step(sub('A'), rival, DUTY)).toBe('not_found')
  })

  it('an NDT company sends the states of the request it was given, without the right to change it', async () => {
    const mine = made('ndt_request', 'mine', { party: 'A', second: 'NDT' })
    await add([mine])
    const who = as('ndt_contractor', 'NDT')
    expect(who.record('ndt_request', 'update')).toBeNull()
    expect(await step(who, mine, ['ndt_contractor'])).toBe('ok')
    expect(await step(who, mine, ['qc_engineer'])).toBe('forbidden')
  })

  it('work that was taken back is no longer work', async () => {
    const weld = made('weld', 'w', { party: 'A' })
    await add([weld])
    await give([weld, 'INSPECTOR'])
    expect(await step(inspector(), weld, ['third_party'])).toBe('ok')
    await end(weld, 'INSPECTOR')
    expect(await step(inspector(), weld, ['third_party'])).toBe('not_found')
  })
})
