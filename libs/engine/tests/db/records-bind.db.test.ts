// A text that fits no record, linked on many records at once (decision 0034 §4a, X46, X41), against a real database:
// which records it may mean, on which of them it is linked, and that all of it is one operation. The types are made up.
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { bindTexts, checkBind, compileRecords, listRecords, textGroups } from '../../src/index.ts'
import type {
  BindAsked,
  BindChecked,
  BoundTexts,
  OptionsRefused,
  RecordToBind,
  TextsToBind,
} from '../../src/index.ts'
import type { NewRow, RequestRow } from '../../src/records/write/index.ts'
import { withRule } from '../records/filled-types.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { brokenIn, filledProject } from './filled-world.ts'
import { fresh, openImportDatabase, uploadsOf } from './import-world.ts'
import { random } from './random-world.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  refusalsOf,
  row,
  undoing,
  WRITE_DEFINITION,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const all = ['read', 'create', 'update', 'delete']
const every = { records: { sheet: all, paper: all, tag: all } }

const DEFINITION = change(
  WRITE_DEFINITION,
  {
    at: ['record_types', 'tag'],
    set: { label, module: 'jobs', key: ['no'], fields: { no: f('text', { required: true }) } },
  },
  // two companies may have one with the same number, and one may be nobody's
  {
    at: ['record_types', 'paper'],
    set: {
      ...{ label, module: 'papers', key: ['no', 'owner'], party_field: 'owner' },
      fields: { no: f('text', { required: true }), owner: f('party'), words: f('text') },
    },
  },
  {
    at: ['record_types', 'sheet'],
    set: {
      ...{ label, module: 'jobs', key: ['no'], party_field: 'holder' },
      fields: {
        ...{ no: f('text', { required: true }), holder: f('party'), words: f('text') },
        ...{ made: f('date'), packed: f('date') },
        paper: f('link', {
          to: 'paper',
          editable_by: ['main', 'sub', 'no_paper', 'no_firm', 'no_owner', 'starts'],
        }),
        crew: f('link', {
          ...{ to: 'tag', many: true, slots: true, max: 3 },
          slot_labels: [1, 2, 3].map((n) => ({
            label: { tr: `Yer ${String(n)}`, en: `Place ${String(n)}` },
          })),
        }),
      },
    },
  },
  {
    at: ['rules'],
    set: [
      {
        ...{ id: 'in_turn', module: 'jobs', label, message: label, record_type: 'sheet' },
        ...{ on: ['create', 'update'], else: 'warn', check: { field: 'packed', gte: 'this.made' } },
        when: { all: ['made', 'packed'].map((field) => ({ field, is_not: null })) },
      },
    ],
  },
  { at: ['roles', 'main'], set: role(every) },
  { at: ['roles', 'sub'], set: role({ ...every, party_scope: 'own' }) },
  { at: ['roles', 'reads'], set: role({ records: { sheet: ['read'], paper: ['read'] } }) },
  // every sheet without the paper: with 'sub' beside it they see the paper of their own alone
  { at: ['roles', 'no_paper'], set: role({ ...every, hidden_fields: { sheet: ['paper'] } }) },
  { at: ['roles', 'no_firm'], set: role({ ...every, hidden_fields: { sheet: ['holder'] } }) },
  { at: ['roles', 'no_owner'], set: role({ ...every, hidden_fields: { paper: ['owner'] } }) },
  // writes the words of every sheet, and with 'sub' beside it the paper of their own
  {
    at: ['roles', 'other_field'],
    set: role({
      records: { sheet: ['read', 'update'], paper: ['read'], tag: ['read'] },
    }),
  },
  // the same without whose the sheets are: those of all companies are one group
  {
    at: ['roles', 'other_field_no_firm'],
    set: role({
      records: { sheet: ['read', 'update'], paper: ['read'], tag: ['read'] },
      hidden_fields: { sheet: ['holder'] },
    }),
  },
  // may open a sheet with a paper and change none
  {
    at: ['roles', 'starts'],
    set: role({ records: { sheet: ['read', 'create'], paper: ['read'] } }),
  },
)
const MODELS = compileRecords(DEFINITION)

let db: WriteDatabase
let at: WriteProject
let main: Writer
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  main = await db.person(at, ['main'])
})
afterEach(async () => {
  expect(await brokenRules(db.owner, at, MODELS)).toEqual([])
})

let made = 0
const sheet = (holder: string | null, texts: Record<string, string>, more = {}): NewRow => {
  made += 1
  const values = { no: `S${String(made)}`, ...(holder === null ? {} : { holder }), ...more }
  return { ...row('sheet', values), texts }
}
const paper = (no: string, owner: string | null): NewRow =>
  row('paper', { no, ...(owner === null ? {} : { owner }) })
const did = async (rows: readonly RequestRow[], who = main): Promise<string> => {
  const wrote = await db.write(at, who, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
/** A sheet as it stands: 'paper > id', 'crew[1] > id', 'crew[1] ? text'. */
const standing = async (id: string): Promise<readonly string[]> => {
  const { data, links } = await recordOf(db.owner, id)
  const texts = Object.entries((data['$text'] ?? {}) as Record<string, string>)
  return [
    ...links.map(({ field, position, to_id: to }) =>
      field === 'paper' ? `paper > ${to}` : `${field}[${String(position)}] > ${to}`,
    ),
    ...texts.map(([path, text]) => `${path} ? ${text}`),
  ].sort()
}
const versionOf = async (id: string): Promise<number> => (await recordOf(db.owner, id)).version

type Asks = Partial<BindAsked>
const look = (who: Writer, asks: Asks = {}): Promise<BindChecked | OptionsRefused> =>
  db.write(at, who, (tx, writer) =>
    checkBind(tx, writer, { type: 'sheet', path: 'paper', text: 'P-1', party: at.us, ...asks }),
  )
const found = async (who: Writer, asks: Asks = {}): Promise<BindChecked> => {
  const checked = await look(who, asks)
  if (!checked.ok) throw new Error(checked.code)
  return checked
}
/** 'us 2/3: P-1 / us (us), ...': the records they may change of those they see, and the candidates. */
const told = async (who: Writer, asks: Asks = {}): Promise<string> => {
  const { candidates, seen, total, items } = await found(who, asks)
  expect(items).toHaveLength(total)
  const named = candidates.map(
    ({ label: name, party, otherParty }) =>
      `${name} (${party?.name ?? '-'}${otherParty ? '!' : ''})`,
  )
  return `${String(total)}/${String(seen)}: ${named.join(', ')}`
}
const bind = (who: Writer, asks: Partial<TextsToBind> = {}): Promise<BoundTexts> =>
  db.write(at, who, (tx, writer) =>
    bindTexts(tx, writer, {
      ...{ type: 'sheet', path: 'paper', text: 'P-1', party: at.us, requestId: randomUUID() },
      ...{ person: who.userId, target: { id: randomUUID(), version: 1 }, items: [] },
      ...asks,
    }),
  )
type Bound = Extract<BoundTexts, { readonly outcome: 'bound' }>
const boundOf = (one: BoundTexts): Bound => {
  if (one.outcome !== 'bound') throw new Error(one.outcome)
  return one
}
const codes = (one: BoundTexts): readonly string[] => boundOf(one).skipped.map(({ code }) => code)
const as1 = ({ id }: { readonly id: string }): RecordToBind => ({ id, version: 1 })
const at1 = (...rows: readonly { readonly id: string }[]): readonly RecordToBind[] => rows.map(as1)
const UNKNOWN = { ok: false, code: 'unknown_field' }

describe('what is linked', () => {
  it('only the text, the place and the company that were agreed to (X46a)', async () => {
    const target = paper('P-1', at.us)
    const [one, two] = [sheet(at.us, { paper: 'P-1' }), sheet(at.us, { paper: 'P-1' })]
    const others = [
      sheet(at.them, { paper: 'P-1' }),
      sheet(null, { paper: 'P-1' }),
      sheet(at.us, { paper: 'p-1' }),
      sheet(at.us, { 'crew[0]': 'P-1' }),
    ]
    await did([target, one, two, ...others])
    const { items, candidates } = await found(main)
    expect(items.map(({ id }) => id).sort()).toEqual([one.id, two.id].sort())
    const [chosen] = candidates
    expect(chosen).toMatchObject({ id: target.id, version: 1, otherParty: false })
    const done = await bind(main, { items, target: as1(target) })
    expect(done).toMatchObject({ outcome: 'bound', written: 2, skipped: [], replayed: false })
    for (const { id } of [one, two]) expect(await standing(id)).toEqual([`paper > ${target.id}`])
    for (const { id } of others) expect(await versionOf(id)).toBe(1)
    expect(await told(main)).toBe('0/0: P-1 / us (us)')
    expect(await told(main, { party: null })).toBe('1/1: P-1 / us (us)')
    // all the others sent by hand
    const again = await bind(main, { items: at1(...others), target: as1(target) })
    expect(again).toMatchObject({ operationId: null, written: 0 })
    expect(codes(again)).toEqual(Array(4).fill('text_changed'))
    for (const { id } of others) expect(await versionOf(id)).toBe(1)
  })

  it('one numbered place, also where the record stands in another one, as a cell does', async () => {
    const [tag, other] = [row('tag', { no: 'T-1' }), row('tag', { no: 'T-2' })]
    await did([tag, other])
    const crew = { set: [{ slot: 0, id: tag.id }] }
    const [free, twice] = [
      sheet(at.us, { 'crew[0]': 'T-9', 'crew[1]': 'T-1' }),
      sheet(at.us, { 'crew[1]': 'T-1' }, { crew }),
    ]
    await did([free, twice])
    const asks = { path: 'crew[1]', text: 'T-1' }
    expect(await told(main, asks)).toBe('2/2: T-1 (-)')
    const then = { tr: 'Yer 2', en: 'Root' }
    const send = { ...asks, items: at1(free, twice), target: as1(tag) }
    const renamed = await bind(main, { ...send, name: then })
    expect(boundOf(renamed).skipped.map(({ fields }) => fields[0]?.code)).toEqual([
      'place_renamed',
      'place_renamed',
    ])
    const done = await bind(main, send)
    expect(boundOf(done)).toMatchObject({ written: 2, skipped: [] })
    expect(await standing(free.id)).toEqual(['crew[0] ? T-9', `crew[1] > ${tag.id}`])
    expect(await standing(twice.id)).toEqual([`crew[0] > ${tag.id}`, `crew[1] > ${tag.id}`])
  })

  it('beside a doubtful value, whose approval stays (X46g)', async () => {
    const target = paper('P-1', at.us)
    const one = sheet(at.us, { paper: 'P-1' }, { made: '2026-03-04', packed: '2026-03-01' })
    await did([target, one])
    const approves = { rule: 'in_turn', path: 'packed', approved: true }
    await did([{ op: 'update', type: 'sheet', id: one.id, version: 1, changes: {}, approves }])
    const items = [{ id: one.id, version: 2 }]
    expect(boundOf(await bind(main, { items, target: as1(target) })).written).toBe(1)
    expect((await recordOf(db.owner, one.id)).data).toHaveProperty('$ok')
  })

  it('and the rules that run on the link, undone with it (X46g)', async () => {
    const own = await openWriteDatabase(withRule({ on: ['update:near'] }))
    try {
      const p = await filledProject(own)
      const box = row('box', { box_no: 'B-1' })
      const seam: NewRow = { ...row('seam', { seam_no: 'S', size: 4 }), texts: { near: 'B-1' } }
      await p.did([box, seam])
      await p.norm({ size_min: 2, rates: { w1: { percent: 10 } } })
      const before = await p.state(seam.id)
      const done = await own.write(p.at, p.boss, async (tx, writer) => {
        const asks = { type: 'seam', path: 'near', text: 'B-1', party: null }
        const checked = await checkBind(tx, writer, asks)
        const target = checked.ok ? checked.candidates[0] : undefined
        if (!checked.ok || target === undefined) throw new Error('no box')
        const frame = { requestId: randomUUID(), person: writer.userId, items: checked.items }
        return bindTexts(tx, writer, { ...asks, ...frame, target })
      })
      expect(boundOf(done).written).toBe(1)
      expect(await p.state(seam.id)).toContain('w1 10 N-1')
      await p.undo(boundOf(done).operationId ?? '')
      expect(await p.state(seam.id)).toBe(before)
      expect((await recordOf(own.owner, seam.id)).data['$text']).toEqual({ near: 'B-1' })
      expect(await brokenIn(own, p.at)).toEqual([])
    } finally {
      await own.close()
    }
  })
})

describe('which records the text may mean', () => {
  it('every one with the number, with its company, that of the records first (X46b)', async () => {
    await did([sheet(at.them, { paper: 'P-1' })])
    await did([
      paper('P-1', at.us),
      paper('P-1', at.them),
      paper('P-1', null),
      paper('P-10', at.us),
    ])
    expect(await told(main, { party: at.them })).toBe(
      '1/1: P-1 / th|em (th|em), P-1 (-), P-1 / us (us!)',
    )
    // who does not see the other one is not told of it
    expect(await told(await db.person(at, ['sub'], at.them), { party: at.them })).toBe(
      '1/1: P-1 / th|em (th|em)',
    )
  })

  it('warns of another company, only where the person sees both, and links it (decision 225)', async () => {
    const [target, one] = [paper('P-1', at.them), sheet(at.us, { paper: 'P-1' })]
    await did([target, one, sheet(null, { paper: 'P-1' })])
    expect(await told(main)).toBe('1/1: P-1 / th|em (th|em!)')
    expect(await told(main, { party: null })).toBe('1/1: P-1 / th|em (th|em)')
    expect(await told(await db.person(at, ['no_firm']))).toBe('2/2: P-1 / th|em (th|em)')
    const { candidates } = await found(await db.person(at, ['no_owner']))
    expect(candidates).toMatchObject([{ party: null, otherParty: false }])
    expect(boundOf(await bind(main, { items: at1(one), target: as1(target) })).written).toBe(1)
  })

  it('warns also where the link is called as the field that says whose the other record is', async () => {
    const named = await openWriteDatabase(
      change(DEFINITION, {
        at: ['record_types', 'sheet', 'fields', 'owner'],
        set: f('link', { to: 'paper', editable_by: ['main'] }),
      }),
    )
    try {
      const there = await named.project()
      const who = await named.person(there, ['main'])
      const rows = [paper('P-1', there.them), sheet(there.us, { owner: 'P-1' })]
      expect(refusalsOf(await named.write(there, who, opening(rows)))).toEqual([])
      const asked = { type: 'sheet', path: 'owner', text: 'P-1', party: there.us }
      const looked = await named.write(there, who, (tx, writer) => checkBind(tx, writer, asked))
      expect(looked).toMatchObject({
        candidates: [{ party: { id: there.them }, otherParty: true }],
      })
    } finally {
      await named.close()
    }
  })

  it('or the one the person has looked for', async () => {
    const [target, one] = [paper('P-01', at.us), sheet(at.us, { paper: 'P-1' })]
    await did([target, one, paper('P-1', at.us)])
    const { candidates, more } = await found(main, { target: target.id })
    expect([candidates.map(({ id }) => id), more]).toEqual([[target.id], false])
  })

  it('says of one that is not seen what it says of none (X41)', async () => {
    const sub = await db.person(at, ['sub'])
    const theirs = paper('P-1', at.them)
    await did([sheet(at.us, { paper: 'P-1' }), sheet(at.us, { paper: 'P-9' })])
    const groups = (): Promise<unknown> =>
      db.write(at, sub, (tx, writer) => {
        const grant = writer.access.record('sheet', 'read')
        if (grant === null) throw new Error('no grant')
        return textGroups(tx, writer, grant)
      })
    const before = [await look(sub), await groups()]
    const none = await look(sub, { target: randomUUID() })
    await did([theirs])
    expect(JSON.stringify([await look(sub), await groups()])).toBe(JSON.stringify(before))
    expect(JSON.stringify(await look(sub, { target: theirs.id }))).toBe(JSON.stringify(none))
    const { items } = await found(sub)
    for (const target of [as1(theirs), { id: randomUUID(), version: 1 }])
      expect(await bind(sub, { items, target })).toEqual({ outcome: 'target_changed' })
  })
})

describe('whose rights count', () => {
  it('sees and changes, sees alone, and neither (X46c)', async () => {
    const target = paper('P-1', at.us)
    const [ours, theirs] = [sheet(at.us, { paper: 'P-1' }), sheet(at.them, { paper: 'P-1' })]
    await did([target, ours, theirs])
    const sub = await db.person(at, ['sub'])
    expect(await told(sub, { party: at.them })).toBe('0/0: P-1 / us (us!)')
    const sent = { items: at1(theirs, ours), target: as1(target) }
    expect(boundOf(await bind(sub, { ...sent, party: at.them })).skipped).toMatchObject([
      { id: theirs.id, code: 'not_found' },
      { id: ours.id, code: 'text_changed' },
    ])
    // they see both papers on every sheet, and write it on none or on their own alone
    const both = await db.person(at, ['sub', 'other_field'])
    expect(await told(both)).toBe('1/1: P-1 / us (us)')
    expect(await told(both, { party: at.them })).toBe('0/1: P-1 / us (us!)')
    const closed = await bind(both, { ...sent, items: at1(theirs), party: at.them })
    expect(codes(closed)).toEqual(['field_read_only'])
    const readOnly = { ok: false, code: 'field_read_only', path: 'paper' }
    for (const roles of [['other_field'], ['reads']]) {
      const who = await db.person(at, roles)
      expect(await look(who)).toEqual(readOnly)
      expect(await bind(who, sent)).toEqual({ outcome: 'field_refused', refused: readOnly })
    }
    expect(await told(await db.person(at, ['starts']))).toBe('0/1: P-1 / us (us)')
    expect(await versionOf(theirs.id)).toBe(1)
  })

  it('a field that is closed on some of the records is not there, whoever asks (finding 1)', async () => {
    const target = paper('P-1', at.us)
    const theirs = sheet(at.them, { paper: 'P-1' })
    await did([target, theirs])
    const some = await db.person(at, ['sub', 'no_paper'])
    const asks = { party: at.them, items: at1(theirs), target: as1(target) }
    const gone = JSON.stringify(await bind(some, { ...asks, path: 'nothing' }))
    expect(gone).toBe(JSON.stringify({ outcome: 'field_refused', refused: UNKNOWN }))
    // the text that stands there and one that does not
    for (const text of ['P-1', 'P-2']) {
      expect(JSON.stringify(await bind(some, { ...asks, text }))).toBe(gone)
      expect(await look(some, { text, party: at.them })).toEqual(UNKNOWN)
    }
    for (const path of ['words', 'crew', 'crew[01]', 'crew[3]', 'paper.no', 'holder', 'made'])
      expect([await look(main, { path }), path]).toEqual([UNKNOWN, path])
    expect(await versionOf(theirs.id)).toBe(1)
  })

  it('a record they do not see is one that is not there, whatever stands on it', async () => {
    const target = paper('P-1', at.us)
    const unseen = [{ paper: 'P-1' }, { paper: 'P-2' }, {}].map((texts) => sheet(at.them, texts))
    await did([target, ...unseen])
    const sub = await db.person(at, ['sub'])
    const items = [...at1(...unseen), { id: randomUUID(), version: 1 }]
    for (const party of [at.us, at.them, null])
      expect(codes(await bind(sub, { items, party, target: as1(target) }))).toEqual(
        items.map(() => 'not_found'),
      )
  })

  it('those they may not write do not take the place of the others', async () => {
    const target = paper('P-1', at.us)
    await did([target])
    await db.owner.query(
      `insert into record (id, account_id, project_id, type, key, party_id, data, definition_version_id, created_by, updated_by)
       select (case when n > 10000 then 'f' else '0' end || substr(gen_random_uuid()::text, 2))::uuid, $1, $2, 'sheet', 'N' || n,
              p.id, jsonb_build_object('no', 'N' || n, 'holder', p.id, '$text', jsonb_build_object('paper', 'P-1')),
              $5, $6, $6
         from generate_series(1, 10002) n
        cross join lateral (select case when n > 10000 then $3::uuid else $4::uuid end as id) p`,
      [at.accountId, at.projectId, at.us, at.them, at.versionId, main.userId],
    )
    const both = await db.person(at, ['sub', 'other_field_no_firm'])
    const { items, seen, total } = await found(both)
    expect([items.length, seen, total]).toEqual([2, 10_002, 2])
    // these sheets have no history: the rules of `afterEach` are not for them
    at = await db.project()
  })

  it('whose the records are is not found out by who does not see it (finding 1)', async () => {
    const target = paper('P-1', at.us)
    const sheets = [at.us, at.them, null, at.us, at.them, null].map((holder) =>
      sheet(holder, { paper: 'P-1' }),
    )
    await did([target, ...sheets])
    const who = await db.person(at, ['no_firm'])
    const parties = [at.us, at.them, null]
    const looked = await Promise.all(parties.map((party) => look(who, { party })))
    expect(new Set(looked.map((one) => JSON.stringify(one))).size).toBe(1)
    expect(await told(who, { party: null })).toBe('6/6: P-1 / us (us)')
    // one request, whatever it says of the company: also when it comes again
    const requestId = randomUUID()
    for (const [i, party] of parties.entries()) {
      const items = at1(...sheets.slice(i, i + 1))
      const done = await bind(who, { party, requestId, items, target: as1(target) })
      expect(boundOf(done)).toMatchObject({ written: 1, skipped: [], replayed: false })
      const again = await bind(who, { party: at.them, requestId, items, target: as1(target) })
      expect(boundOf(again)).toMatchObject({ written: 1, skipped: [], replayed: true })
    }
  })
})

describe('one operation', () => {
  it('is undone as a whole, done again, and leaves what was changed since (X46d)', async () => {
    const [target, other] = [paper('P-1', at.us), paper('P-2', at.us)]
    const [one, two] = [sheet(at.us, { paper: 'P-1' }), sheet(at.us, { paper: 'P-1' })]
    await did([target, other, one, two])
    const done = boundOf(await bind(main, { items: at1(one, two), target: as1(target) }))
    const { rows } = await db.owner.query(
      `select path from record_change where operation_id = $1 and record_id = $2 order by seq`,
      [done.operationId, one.id],
    )
    expect(rows).toHaveLength(2)
    const undone = await db.write(at, main, undoing(done.operationId))
    expect(undone).toMatchObject({ outcome: 'reverted', records: 2, skipped: [] })
    for (const { id } of [one, two]) expect(await standing(id)).toEqual(['paper ? P-1'])
    const back = undone.outcome === 'reverted' ? undone.operationId : null
    expect(await db.write(at, main, undoing(back))).toMatchObject({ records: 2, skipped: [] })
    for (const { id } of [one, two]) expect(await standing(id)).toEqual([`paper > ${target.id}`])
    const three = sheet(at.us, { paper: 'P-1' })
    const four = sheet(at.us, { paper: 'P-1' })
    await did([three, four])
    const next = boundOf(await bind(main, { items: at1(three, four), target: as1(target) }))
    await did([changed('sheet', three.id, 2, { paper: { id: other.id } })])
    expect(await db.write(at, main, undoing(next.operationId))).toMatchObject({
      ...{ outcome: 'reverted', records: 1, skipped: [{ id: three.id, code: 'changed' }] },
    })
    expect(await standing(three.id)).toEqual([`paper > ${other.id}`])
    expect(await standing(four.id)).toEqual(['paper ? P-1'])
  })

  it('of one record is a change of many as well', async () => {
    const [target, one] = [paper('P-1', at.us), sheet(at.us, { paper: 'P-1' })]
    await did([target, one])
    const { operationId } = boundOf(
      await bind(main, { items: at1(one), target: as1(target), text: 'P-1' }),
    )
    const { rows } = await db.owner.query<{ kind: string; source_ref: string; n: number }>(
      'select kind, source_ref, record_count::int as n from operation where id = $1',
      [operationId],
    )
    expect(rows).toEqual([
      {
        kind: 'bulk_edit',
        source_ref: expect.stringMatching(/^text_bind:[\da-f]{64}$/) as string,
        n: 1,
      },
    ])
  })

  it('holds every part, each written once (X46e)', async () => {
    const target = paper('P-1', at.us)
    await did([target])
    const sheets = Array.from({ length: 2500 }, () => sheet(at.us, { paper: 'P-1' }))
    for (let i = 0; i < 3; i += 1) await did(sheets.slice(i * 1000, (i + 1) * 1000))
    const { items, total } = await found(main)
    expect(total).toBe(2500)
    const requestId = randomUUID()
    const send = (from: number, more: Partial<TextsToBind> = {}): Promise<BoundTexts> =>
      bind(main, {
        ...{ requestId, target: as1(target), items: items.slice(from, from + 1000) },
        ...more,
      })
    const parts = [await send(0), await send(0), await send(1000), await send(2000)].map(boundOf)
    expect(parts.map(({ written, replayed }) => [written, replayed])).toEqual([
      [1000, false],
      [1000, true],
      [1000, false],
      [500, false],
    ])
    expect(new Set(parts.map(({ operationId }) => operationId)).size).toBe(1)
    const others: Partial<TextsToBind>[] = [
      { text: 'P-2' },
      { path: 'crew[0]' },
      { party: at.them },
      { target: { id: randomUUID(), version: 1 } },
    ]
    for (const more of others) expect(await send(0, more)).toEqual({ outcome: 'request_taken' })
    const wrote = writtenOf(
      await db.write(at, main, opening([paper('P-3', null)], { requestId: randomUUID() })),
    )
    expect(wrote.written).toHaveLength(1)
    const undone = await db.write(at, main, undoing(parts[0]?.operationId ?? ''))
    expect(undone).toMatchObject({ outcome: 'reverted', records: 2500, skipped: [] })
    expect(await send(0)).toEqual({ outcome: 'not_resumable' })
    expect((await found(main)).total).toBe(2500)
  })

  it('has no more records than can be undone (X46e)', async () => {
    const target = paper('P-1', at.us)
    await did([target])
    await db.owner.query(
      `insert into record (id, account_id, project_id, type, key, party_id, data, definition_version_id, created_by, updated_by)
       select gen_random_uuid(), $1, $2, 'sheet', 'N' || n, $3::uuid, jsonb_build_object('no', 'N' || n, 'holder', $3::uuid,
                                                                '$text', jsonb_build_object('paper', 'P-1')),
              $4, $5, $5 from generate_series(1, 10001) n`,
      [at.accountId, at.projectId, at.us, at.versionId, main.userId],
    )
    const { items, seen, total } = await found(main)
    expect([items.length, seen, total]).toEqual([10_000, 10_001, 10_001])
    const requestId = randomUUID()
    const send = (some: readonly RecordToBind[]): Promise<BoundTexts> =>
      bind(main, { requestId, items: some, target: as1(target) })
    for (let i = 0; i < 10; i += 1)
      expect(boundOf(await send(items.slice(i * 1000, (i + 1) * 1000))).written).toBe(1000)
    const rest = (await found(main)).items
    expect(rest).toHaveLength(1)
    expect(await send(rest)).toEqual({ outcome: 'too_many_records' })
    // these sheets have no history: the rules of `afterEach` are not for them
    at = await db.project()
  })

  it('is begun by nobody else, and goes on by nobody else', async () => {
    const [target, one] = [paper('P-1', at.us), sheet(at.us, { paper: 'P-1' })]
    await did([target, one])
    const asks = { items: at1(one), target: as1(target) }
    expect(await bind(main, { ...asks, person: randomUUID() })).toEqual({
      outcome: 'person_changed',
    })
    const requestId = randomUUID()
    await bind(main, { ...asks, requestId })
    await db.owner.query('update project_member set party_id = $1 where user_id = $2', [
      ...[at.them, main.userId],
    ])
    expect(await bind(main, { ...asks, requestId })).toEqual({ outcome: 'party_changed' })
  })
})

it('leaves what was changed between the question and the answer (X46f)', async () => {
  const [target, other] = [paper('P-1', at.us), paper('P-2', at.us)]
  await did([target, other])
  const sheets = Array.from({ length: 5 }, () => sheet(at.us, { paper: 'P-1' }))
  await did(sheets)
  const [words, text, linked, bin, still] = sheets.map(({ id }) => id) as [
    ...[string, string, string, string, string],
  ]
  await did([
    changed('sheet', words, 1, { words: 'new' }),
    { ...changed('sheet', text, 1, {}), texts: { paper: 'P-9' } } as RequestRow,
    changed('sheet', linked, 1, { paper: { id: other.id } }),
    erased('sheet', bin, 1),
  ])
  const late = sheet(at.us, { paper: 'P-1' })
  await did([late])
  const done = await bind(main, { items: at1(...sheets), target: as1(target) })
  expect(boundOf(done).skipped.map(({ id, code }) => [id, code])).toEqual([
    [words, 'version_conflict'],
    [text, 'version_conflict'],
    [linked, 'version_conflict'],
    [bin, 'record_deleted'],
  ])
  expect(await standing(words)).toEqual(['paper ? P-1'])
  expect(await standing(text)).toEqual(['paper ? P-9'])
  expect(await standing(linked)).toEqual([`paper > ${other.id}`])
  expect(await standing(still)).toEqual([`paper > ${target.id}`])
  expect(await standing(late.id)).toEqual(['paper ? P-1'])
  // the record to link to: another company, then the bin
  const rest = { items: at1(late), target: as1(target) }
  await did([changed('paper', target.id, 1, { owner: at.them })])
  expect(await bind(main, rest)).toEqual({ outcome: 'target_changed' })
  const alone = paper('P-3', at.us)
  await did([alone])
  await did([erased('paper', alone.id, 1)])
  for (const version of [1, 2])
    expect(await bind(main, { ...rest, target: { id: alone.id, version } })).toEqual({
      outcome: 'target_changed',
    })
})

it('stays when the upload that opened the record is undone', async () => {
  const own = await openImportDatabase()
  try {
    const place = await own.project()
    const who = await own.person(place, ['loader', 'opener'])
    const uploads = uploadsOf(own, place)
    const box = row('box', { box_no: 'B-1' })
    expect(refusalsOf(await own.write(place, who, opening([box])))).toEqual([])
    const run = await uploads.open(who)
    const [one, two] = [1, 2].map((n) => ({ ...fresh(n, {}), texts: { shelf: 'B-1' } }))
    if (one === undefined || two === undefined) throw new Error('two')
    await uploads.send(who, run, 1, [one, two], { last: true })
    const asks = { type: 'crate', path: 'shelf', text: 'B-1', party: null }
    const done = await own.write(place, who, (tx, writer) =>
      bindTexts(tx, writer, {
        ...{ ...asks, requestId: randomUUID(), person: who.userId },
        ...{ items: at1(one), target: { id: box.id, version: 1 } },
      }),
    )
    expect(boundOf(done).written).toBe(1)
    await uploads.undoAll(who, run)
    expect((await uploads.crates()).map(({ id, deleted }) => [id, deleted])).toEqual([
      [one.id, false],
      [two.id, true],
    ])
  } finally {
    await own.close()
  }
})

/** More of them, for a longer look by hand. */
const WORLDS = Number(process.env['BIND_WORLDS'] ?? 6)
it.each(Array.from({ length: WORLDS }, (_v, i) => (i + 1) * 7_919))(
  'links, is undone and is written over in any order (world %i)',
  async (seed) => {
    const next = random(seed)
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
    const papers = [paper('P-1', at.us), paper('P-2', at.them)]
    const sheets = Array.from({ length: 10 }, (_v, i) =>
      sheet(i % 2 === 0 ? at.us : at.them, { paper: pick(['P-1', 'P-2']) }),
    )
    await did([...papers, ...sheets])
    /** What the paper of each sheet is by hand, and after which operation it was last touched. */
    const now = new Map(sheets.map(({ id, texts }) => [id, `? ${texts?.['paper'] ?? ''}`]))
    const last = new Map<string, string>()
    const log: { id: string; was: ReadonlyMap<string, string> }[] = []
    const noted = (id: string | null, was: ReadonlyMap<string, string>): void => {
      if (id === null || was.size === 0) return
      for (const one of was.keys()) last.set(one, id)
      log.push({ id, was })
    }
    for (let i = 0; i < 40; i += 1) {
      const dice = next()
      if (dice < 0.45) {
        const [party, text, target] = [pick([at.us, at.them]), pick(['P-1', 'P-2']), pick(papers)]
        const { items } = await found(main, { party, text })
        const holders = sheets.filter((_v, n) => (n % 2 === 0) === (party === at.us))
        const wanted = holders.flatMap(({ id }) => (now.get(id) === `? ${text}` ? [id] : []))
        expect(items.map(({ id }) => id).sort()).toEqual([...wanted].sort())
        if (items.length === 0) continue
        const some = items.filter(() => next() < 0.7)
        if (some.length === 0) continue
        const done = boundOf(await bind(main, { party, text, items: some, target: as1(target) }))
        expect([done.written, done.skipped]).toEqual([some.length, []])
        noted(done.operationId, new Map(some.map(({ id }) => [id, now.get(id) ?? ''])))
        for (const { id } of some) now.set(id, `> ${target.id}`)
      } else if (dice < 0.7) {
        const { id } = pick(sheets)
        const was = now.get(id) ?? ''
        const to = pick([null, ...papers.map((one) => one.id)])
        const said = to === null ? '' : `> ${to}`
        if (said === was) continue
        const change = { paper: to === null ? null : { id: to } }
        noted(await did([changed('sheet', id, await versionOf(id), change)]), new Map([[id, was]]))
        now.set(id, said)
      } else if (log.length > 0) {
        const { id: operation, was } = pick(log)
        const undone = await db.write(at, main, undoing(operation))
        if (undone.outcome !== 'reverted') continue
        const back = new Map<string, string>()
        for (const [id, before] of was) {
          const [stands = ''] = (await standing(id)).map((one) => one.replace('paper ', ''))
          const then = now.get(id) ?? ''
          // touched since: it stays, unless it came back to what the operation had left
          if (last.get(id) === operation) expect(stands).toBe(before)
          else expect([then, before]).toContain(stands)
          if (stands !== then) back.set(id, then)
          now.set(id, stands)
        }
        noted(undone.operationId, back)
      }
      for (const [id, said] of now)
        expect((await standing(id)).join()).toBe(said === '' ? '' : `paper ${said}`)
    }
    const stands = await db.write(at, main, (tx, writer) => {
      const grant = writer.access.record('sheet', 'read')
      if (grant === null) throw new Error('no grant')
      const asked = { columns: [], filter: { has_text: 'paper' }, sort: [], offset: 0, limit: 50 }
      return listRecords(tx, writer, { read: grant }, asked)
    })
    if (!stands.ok) throw new Error(stands.code)
    expect(stands.rows).toHaveLength([...now.values()].filter((one) => one[0] === '?').length)
  },
)
