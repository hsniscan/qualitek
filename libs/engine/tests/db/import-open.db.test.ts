// What a file names and is not there: asked for, opened and undone with the upload (decision 0034 §4; X14, X25).
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { checkOpens, compileRecords, openRun, undoRun, writeChunk } from '../../src/index.ts'
import type {
  ChunkResponse,
  ImportRow,
  OpensChecked,
  OpensRequest,
  UndoResponse,
} from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { COMPARE_DEFINITION, put } from './compare-world.ts'
import type { Desk } from './compare-world.ts'
import { brokenRules } from './write-checks.ts'
import { changed, openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const all = ['read', 'create', 'update', 'delete', 'import']
const own = { lane: all, sheet: all, piece: all, seal: all, paper: all }
const label = { tr: 'Açan', en: 'Who opens' }
const DEFINITION: JsonObject = change(
  COMPARE_DEFINITION,
  { at: ['record_types', 'sheet', 'fields', 'lane'], set: f('link', { to: 'lane' }) },
  { at: ['record_types', 'sheet', 'fields', 'revision'], set: f('text', { required: true }) },
  // in no order: the links of the types say which is the first
  { at: ['imports', 'joints', 'open'], set: ['piece', 'sheet', 'lane', 'seals'] },
  { at: ['imports', 'joints_only', 'open'], set: ['sheet'] },
  ...['joint_no', 'piece'].map((field) => ({
    at: ['record_types', 'joint', 'fields', field, 'editable_by'],
    set: ['loader', 'fewer', 'chief', 'narrow', 'blind'],
  })),
  { at: ['roles', 'loader'], set: { ...role({ records: { ...own, joint: all } }), label } },
  // no seal
  {
    at: ['roles', 'fewer'],
    set: role({ records: { ...own, seal: ['read'], joint: all } }),
  },
  {
    at: ['roles', 'chief'],
    set: role({
      ...{ definition: 'edit', manage_users: true },
      records: { ...own, seal: ['read'], joint: all },
    }),
  },
  // opens everything, and uploads nothing
  {
    at: ['roles', 'by_hand'],
    set: role({ records: { ...own, joint: ['read', 'create', 'update', 'delete'] } }),
  },
  { at: ['roles', 'narrow'], set: role({ party_scope: 'own', records: { ...own, joint: all } }) },
  {
    at: ['roles', 'blind'],
    set: role({ records: { ...own, joint: all }, hidden_fields: { joint: ['seals'] } }),
  },
)
const MODELS = compileRecords(DEFINITION)

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['loader'])
})
const desk = (who: Writer = boss, place: WriteProject = at): Desk => ({ db, at: place, who })

const start = async (who: Writer, importId = 'joints'): Promise<string> => {
  const id = randomUUID()
  const opened = await db.write(at, who, (tx, writer) =>
    openRun(tx, writer, id, {
      ...{ person: who.userId, type: 'joint', importId, mappingId: null },
      ...{ fileName: 'list.xlsx', fileHash: 'a'.repeat(64), fileRows: 9 },
    }),
  )
  if (opened.outcome !== 'opened') throw new Error(opened.outcome)
  return id
}
const send = async (
  who: Writer,
  runId: string,
  part: number,
  rows: readonly ImportRow[],
): Promise<ChunkResponse> => {
  const written = await db.write(at, who, (tx, writer) =>
    writeChunk(tx, writer, {
      ...{ runId, part, rows, last: false, digest: String(part) },
      ...{ person: who.userId, planned: rows.length },
    }),
  )
  if (written.outcome !== 'written') throw new Error(written.outcome)
  return written.response
}
const undo = async (who: Writer, id: string, part: number): Promise<UndoResponse> => {
  const undone = await db.write(at, who, (tx, writer) =>
    undoRun(tx, writer, { id, person: who.userId, part }),
  )
  if (undone.outcome !== 'undone') throw new Error(undone.outcome)
  return undone.response
}
let line = 0
const opened = (type: string, values: object, id: string = randomUUID()): ImportRow => ({
  ...{ op: 'create', id, type, row: (line += 1), values: values as JsonObject },
})
/** Keys of the records that are there, by type. */
const standing = async (): Promise<Readonly<Record<string, readonly string[]>>> => {
  const { rows } = await db.owner.query<{ type: string; key: string }>(
    `select type, key from record where project_id = $1 and deleted_at is null order by type, key`,
    [at.projectId],
  )
  return Object.fromEntries(
    [...Map.groupBy(rows, ({ type }) => type)].map(([type, of]) => [type, of.map((r) => r.key)]),
  )
}

/** One of each type, and the joint on them. */
function file(): { opens: ImportRow[]; joint: ImportRow; ids: Record<string, string> } {
  const [lane, sheet, piece, seal] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  const joint = randomUUID()
  return {
    ids: { lane, sheet, piece, seal, joint },
    opens: [
      opened('lane', { lane_no: 'L-1' }, lane),
      opened('sheet', { sheet_no: 'S-1', revision: '0', lane: { id: lane } }, sheet),
      opened('piece', { piece_no: 'P-1', sheet: { id: sheet } }, piece),
      opened('seal', { seal_no: 'K-014', owner: at.us }, seal),
    ],
    joint: opened(
      'joint',
      {
        ...{ joint_no: 'W01', kind: 'red', lane: { id: lane }, sheet: { id: sheet } },
        ...{ piece: { id: piece }, seals: { set: [{ slot: 0, id: seal }] } },
      },
      joint,
    ),
  }
}
const FULL = {
  ...{ joint: ['S-1|P-1|W01'], lane: ['L-1'], piece: ['S-1|P-1'], sheet: ['S-1'] },
  seal: [expect.stringContaining('K-014')],
}

describe('writing what is opened', () => {
  it.each([
    ['in a part of their own', true],
    ['in the part of the row that names them', false],
  ])('opens four types %s, and all of it goes when it is undone', async (_name, isApart) => {
    const { opens, joint } = file()
    const run = await start(boss)
    const parts = isApart ? [opens, [joint]] : [[...opens, joint]]
    for (const [n, rows] of parts.entries())
      expect(await send(boss, run, n + 1, rows)).toMatchObject({ refused: [] })
    expect(await standing()).toEqual(FULL)
    // sent once more nothing is opened twice
    const again = await send(boss, run, 1, parts[0] ?? [])
    expect(again).toMatchObject({
      replayed: true,
      run: { opened: 5, planned: parts.at(-1)?.length },
    })
    expect(await standing()).toEqual(FULL)
    const { rows } = await db.owner.query(`select 1 from operation where project_id = $1`, [
      at.projectId,
    ])
    expect(rows).toHaveLength(1)
    for (let part = parts.length; part > 0; part -= 1)
      expect(await undo(boss, run, part)).toMatchObject({ skipped: [] })
    expect(await standing()).toEqual({})
    const broken = await brokenRules(db.owner, at, MODELS)
    expect(broken.filter((one) => !/: version \d+ after \d+$/.test(one))).toEqual([])
  })

  it('refuses the type the person may not open, and what stands on it alone', async () => {
    const who = await db.person(at, ['fewer'])
    const { opens, joint, ids } = file()
    const run = await start(who)
    const seal = opens[3]?.row
    expect(await send(who, run, 1, opens)).toMatchObject({
      ...{ written: [{ id: ids['lane'] }, { id: ids['sheet'] }, { id: ids['piece'] }] },
      refused: [{ id: ids['seal'], row: seal, code: 'no_create', fields: [] }],
    })
    // the usual answer to a link that is not there; the part goes on
    const other = { sheet: { id: ids['sheet'] }, joint_no: 'W02', kind: 'red' }
    expect(await send(who, run, 2, [joint, opened('joint', other)])).toMatchObject({
      refused: [{ id: ids['joint'], fields: [{ path: 'seals', code: 'link_not_found' }] }],
      run: { opened: 4, refused: 2 },
    })
    expect(await standing()).toMatchObject({ joint: ['S-1||W02'], sheet: ['S-1'] })
    expect(await standing()).not.toHaveProperty('seal')
  })

  it('opens nothing for whoever does not upload into the type', async () => {
    const who = await db.person(at, ['by_hand'])
    await expect(start(who)).rejects.toThrow('forbidden')
    // nor when the right went after the upload began
    const run = await start(boss)
    await db.owner.query(
      `update project_member set role_keys = array['by_hand'] where user_id = $1`,
      [boss.userId],
    )
    await expect(send(boss, run, 1, file().opens)).rejects.toThrow('forbidden')
    expect(await standing()).toEqual({})
  })

  it('takes no other type, no other thing done with one, and nothing of an entry that opens none', async () => {
    const lane = randomUUID()
    await put(desk(), row('lane', { lane_no: 'L-1' }, lane))
    const run = await start(boss)
    const paper = opened('paper', { paper_no: 'WP-1' })
    const update: ImportRow = {
      ...{ op: 'update', id: lane, type: 'lane', row: 7, version: 1, changes: { lane_no: 'L-2' } },
    }
    const code = 'no_create'
    expect((await send(boss, run, 1, [paper, update])).refused).toMatchObject([{ code }, { code }])
    const only = await start(boss, 'joints_only')
    expect((await send(boss, only, 1, file().opens)).refused).toHaveLength(4)
    // a link the person does not see opens nothing either
    const blind = await db.person(at, ['blind'])
    const seal = opened('seal', { seal_no: 'K-1', owner: at.us })
    expect((await send(blind, await start(blind), 1, [seal])).refused).toMatchObject([{ code }])
    expect(await standing()).toEqual({ lane: ['L-1'] })
  })

  it('does not open on a record of another project', async () => {
    const elsewhere = await db.project()
    const them = await db.person(elsewhere, ['loader'])
    const sheet = randomUUID()
    await put(desk(them, elsewhere), row('sheet', { sheet_no: 'S-1', revision: '0' }, sheet))
    const run = await start(boss)
    const answer = async (id: string, part: number): Promise<unknown> => {
      const piece = opened('piece', { piece_no: 'P-1', sheet: { id } })
      const { refused } = await send(boss, run, part, [piece])
      return refused.map(({ code, fields }) => ({ code, fields }))
    }
    const said = await answer(sheet, 1)
    expect(said).toMatchObject([{ fields: [{ path: 'sheet', code: 'link_not_found' }] }])
    expect(said).toEqual(await answer(randomUUID(), 2))
    expect(await standing()).toEqual({})
  })
})

it('leaves what it opened where somebody works with it since', async () => {
  const { opens, joint, ids } = file()
  const run = await start(boss)
  await send(boss, run, 1, opens)
  await send(boss, run, 2, [joint])
  const other = await db.person(at, ['loader'])
  const values = { sheet: { id: ids['sheet'] }, joint_no: 'W90', kind: 'red' }
  await put(desk(other), row('joint', values))
  expect(await undo(boss, run, 2)).toMatchObject({ skipped: [] })
  const { skipped } = await undo(boss, run, 1)
  expect(skipped.map(({ id }) => id).toSorted()).toEqual([ids['sheet'], ids['lane']].toSorted())
  expect(await standing()).toEqual({ joint: ['S-1||W90'], lane: ['L-1'], sheet: ['S-1'] })
  // and so it is with one that was only changed
  const second = await start(boss)
  const seal = randomUUID()
  await send(boss, second, 1, [opened('seal', { seal_no: 'K-2', owner: at.us }, seal)])
  await put(desk(other), changed('seal', seal, 1, { seal_no: 'K-3' }))
  expect((await undo(boss, second, 1)).skipped).toMatchObject([{ id: seal }])
})

describe('asking what may be opened', () => {
  type Opens = OpensRequest['opens'][number]
  const one = (type: string, key: object, values: object = {}): Opens => ({
    ...{ type, id: randomUUID(), key: key as JsonObject, values: values as JsonObject },
  })
  const checked = (
    who: Writer,
    opens: readonly Opens[],
    more: object = {},
  ): Promise<OpensChecked> =>
    db.write(at, who, (tx, writer) =>
      checkOpens(tx, writer, 'joint', { importId: 'joints', opens, ...more }),
    )
  type Told = Extract<OpensChecked, { readonly ok: true }>
  const asked = async (who: Writer, ...opens: readonly Opens[]): Promise<Told> => {
    const answer = await checked(who, opens)
    if (!answer.ok) throw new Error(answer.code)
    return answer
  }
  const NOTHING = { similar: [], like: [], required: [], code: null }

  it('says the types in the order they are opened, and by whom only to whoever sees the roles', async () => {
    const types = ['lane', 'sheet', 'piece', 'seal']
    const may = types.map((type) => ({ type, canOpen: true, roles: null }))
    expect((await asked(boss)).types).toEqual(may)
    const closed = (roles: unknown): object[] => [
      ...may.slice(0, 3),
      { type: 'seal', canOpen: false, roles },
    ]
    const fewer = await db.person(at, ['fewer'])
    expect((await asked(fewer)).types).toEqual(closed(null))
    const { types: told } = await asked(await db.person(at, ['chief']))
    expect(told).toEqual(closed(expect.arrayContaining([label])))
    // those that only see it are not among them
    expect(told[3]?.roles).toHaveLength(4)
    const blind = await db.person(at, ['blind'])
    expect((await asked(blind)).types).toEqual(may.slice(0, 3))
    const answer = await checked(boss, [], { importId: 'joints_only' })
    expect(answer).toMatchObject({ types: [{ type: 'sheet', canOpen: false }] })
  })

  it('names those almost alike on the same record, there and in the list', async () => {
    const [sheet, other, piece] = [randomUUID(), randomUUID(), randomUUID()]
    await put(
      desk(),
      row('sheet', { sheet_no: 'S-1', revision: '0' }, sheet),
      row('sheet', { sheet_no: 'S-2', revision: '0' }, other),
    )
    await put(desk(), row('piece', { sheet: { id: sheet }, piece_no: 'P-01' }, piece))
    const fresh = one('sheet', { sheet_no: 'S-03' }, { revision: '0' })
    const opens = [
      one('piece', { sheet, piece_no: 'P1' }),
      one('piece', { sheet: other, piece_no: 'P1' }),
      one('piece', { sheet: fresh.id, piece_no: 'P1' }),
      one('piece', { sheet: fresh.id, piece_no: 'p-01' }),
      one('piece', { sheet: fresh.id, piece_no: 'P-2' }),
      fresh,
    ]
    const [third, fourth] = [opens[2]?.id, opens[3]?.id]
    expect((await asked(boss, ...opens)).opens).toEqual(
      [
        { similar: [{ id: piece, key: 'S-1|P-01' }] },
        {},
        { like: [fourth] },
        { like: [third] },
        {},
        {},
      ].map((more, n) => ({ ...NOTHING, id: opens[n]?.id, ...more })),
    )
  })

  it('says what is empty and what could not be written', async () => {
    const elsewhere = await db.project()
    const answers = await asked(
      boss,
      one('sheet', { sheet_no: 'S-1' }),
      one('sheet', { sheet_no: 'S-2' }, { revision: '0', nothing: 1 }),
      one('sheet', { sheet_no: 'S-3' }, { revision: '0', lane: randomUUID() }),
      one('seal', { seal_no: 'K-1', owner: elsewhere.us }),
    )
    expect(answers.opens).toMatchObject([
      { required: ['revision'], code: null },
      { required: [], code: 'unknown_field' },
      { required: [], code: 'link_not_found' },
      { required: [], code: 'party_unknown' },
    ])
    const fewer = await db.person(at, ['fewer'])
    const { opens } = await asked(fewer, one('seal', { seal_no: 'K-1', owner: at.us }))
    expect(opens).toMatchObject([{ required: [], code: 'no_create' }])
  })

  it('does not tell of a record or a company the person does not see', async () => {
    const [sheet, seal] = [randomUUID(), randomUUID()]
    await put(
      desk(),
      row('sheet', { sheet_no: 'S-70', revision: '0' }, sheet),
      row('seal', { seal_no: 'K-070', owner: at.them }, seal),
    )
    const narrow = await db.person(at, ['narrow'])
    const said = async (...opens: readonly Opens[]): Promise<readonly object[]> =>
      (await asked(narrow, ...opens)).opens.map((answer) => ({ ...answer, id: '' }))
    const sheetOf = (no: string): Opens => one('sheet', { sheet_no: no }, { revision: '0' })
    const sealOf = (no: string, owner: string): Opens => one('seal', { seal_no: no, owner })
    const pieceOn = (id: string): Opens => one('piece', { sheet: id, piece_no: 'P-1' })
    expect(await said(sheetOf('S70'), sealOf('K70', at.us), pieceOn(sheet))).toEqual(
      await said(sheetOf('S99'), sealOf('K99', at.us), pieceOn(randomUUID())),
    )
    expect(await said(sealOf('K70', at.them))).toEqual(await said(sealOf('K70', randomUUID())))
    // who sees them is told
    const { opens } = await asked(boss, sheetOf('S70'), sealOf('K70', at.them))
    expect(opens).toMatchObject([{ similar: [{ id: sheet }] }, { similar: [{ id: seal }] }])
  })

  it('is asked by whoever uploads, about what the entry opens', async () => {
    const by_hand = await db.person(at, ['by_hand'])
    expect(await checked(by_hand, [])).toEqual({ ok: false, code: 'forbidden' })
    const twice = one('lane', { lane_no: 'L-1' })
    const invalid = { ok: false, code: 'invalid_request' }
    expect(await checked(boss, [one('paper', { paper_no: 'WP-1' })])).toEqual(invalid)
    expect(await checked(boss, [one('nothing', {})])).toEqual(invalid)
    expect(await checked(boss, [twice, twice])).toEqual(invalid)
    expect(await checked(boss, [], { importId: 'nothing' })).toEqual(invalid)
  })

  it('answers a long list in time, all of it almost alike', async () => {
    const opens = Array.from({ length: 4000 }, (_v, n) =>
      one('sheet', { sheet_no: `S-${n.toString(2)}` }, { revision: '0' }),
    )
    const from = performance.now()
    const answers = await asked(boss, ...opens)
    expect(answers.opens).toHaveLength(4000)
    expect(performance.now() - from).toBeLessThan(5000)
  })
})
