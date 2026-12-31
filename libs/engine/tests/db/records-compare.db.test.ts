// The rows of a file beside the records (decision 0034 §3; X13, X14, X15, X19, X27, X37, X41, X47).
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { COMPARE_DEFINITION, compared, put, ref, val } from './compare-world.ts'
import type { Cells, Desk } from './compare-world.ts'
import { changed, erased, openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

let db: WriteDatabase
let desk: Desk
beforeAll(async () => {
  db = await openWriteDatabase(COMPARE_DEFINITION)
})
afterAll(() => db.close())

const at = { lane: '', sheet: '', other: '', piece: '', paper: '', joint: '' }
const FULL: Cells = {
  ...{ sheet: ref('S-1'), piece: ref('P-01'), joint_no: val('W01') },
  ...{ paper: ref('WP-1'), kind: val('red'), 'seals[0]': ref('K-014') },
}
beforeEach(async () => {
  const project = await db.project()
  desk = { db, at: project, who: await db.person(project, ['loader']) }
  for (const name of Object.keys(at) as (keyof typeof at)[]) at[name] = randomUUID()
  const seal = randomUUID()
  await put(
    desk,
    row('lane', { lane_no: 'L-1' }, at.lane),
    row('sheet', { sheet_no: 'S-1' }, at.sheet),
    row('sheet', { sheet_no: 'S-2' }, at.other),
    row('paper', { paper_no: 'WP-1', owner: project.us }, at.paper),
    row('seal', { seal_no: 'K-014', owner: project.us }, seal),
  )
  await put(
    desk,
    row('piece', { sheet: { id: at.sheet }, piece_no: 'P-01' }, at.piece),
    row('piece', { sheet: { id: at.other }, piece_no: 'P-01' }),
  )
  await put(
    desk,
    row(
      'joint',
      {
        ...{ sheet: { id: at.sheet }, piece: { id: at.piece }, joint_no: 'W01', kind: 'red' },
        ...{ lane: { id: at.lane }, paper: { id: at.paper }, firm: project.us, secret: 'x' },
        seals: { set: [{ slot: 0, id: seal }] },
      },
      at.joint,
    ),
  )
})
const as = async (role: string, party?: string): Promise<Desk> => ({
  ...desk,
  who: await db.person(desk.at, [role], party),
})
const kinds = (answers: readonly { readonly is: string }[]): string[] => answers.map(({ is }) => is)

describe('what a row is', () => {
  it('is the same whatever way its number is written, and an empty cell is no difference', async () => {
    const [same, loose] = await compared(desk, [
      { ...FULL, made_on: val(null), size: val('') },
      { ...FULL, joint_no: val('w01') },
    ])
    expect(same).toMatchObject({ is: 'same', id: at.joint, version: 1, texts: {} })
    expect(loose?.is).toBe('same')
  })

  it('is different cell by cell', async () => {
    const [one] = await compared(desk, [{ ...FULL, kind: val('blue'), size: val(4) }])
    expect(one).toMatchObject({ is: 'differs', id: at.joint, formerKey: null, locked: [] })
    if (one?.is !== 'differs') throw new Error(one?.is)
    expect(one.cells).toEqual([
      expect.objectContaining({
        ...{ path: 'kind', now: { value: 'red' }, next: { value: 'blue' }, wasEmpty: false },
      }),
      expect.objectContaining({ path: 'size', now: null, next: { value: 4 }, wasEmpty: true }),
    ])
  })

  it('looks a piece up on its own sheet, and never by its number alone', async () => {
    const [other, none] = await compared(desk, [
      { ...FULL, sheet: ref('S-2') },
      { ...FULL, sheet: ref('S-9') },
    ])
    expect(other).toMatchObject({ is: 'new', similar: [] })
    expect(other?.links['piece']).not.toBe(at.piece)
    expect(none).toMatchObject({ is: 'refused', code: 'key_text' })
  })

  it('finds it by the number it had', async () => {
    await put(desk, changed('joint', at.joint, 1, { joint_no: 'W07' }))
    const [one] = await compared(desk, [FULL])
    expect(one).toMatchObject({ is: 'differs', id: at.joint, formerKey: 'S-1|P-01|W01' })
  })

  it('says what a new one lacks, and takes a text for a value there', async () => {
    const base: Cells = { ...FULL, joint_no: val('W02') }
    const without: Cells = { ...base, kind: val(null) }
    const answers = await compared(desk, [base, without, { ...base, kind: { text: 'BWX' } }])
    expect(answers[0]).toMatchObject({ is: 'new', similar: [] })
    expect(answers[1]).toMatchObject({
      is: 'refused',
      code: 'required',
      fields: [{ path: 'kind' }],
    })
    expect(answers[2]).toMatchObject({ is: 'new', texts: { kind: 'BWX' } })
  })

  it('takes what fits no field as a text, but not over a value', async () => {
    const [one, full, tooMuch] = await compared(desk, [
      { ...FULL, made_on: { text: '#N/A' }, 'seals[1]': ref('K-9'), size: val(400) },
      { ...FULL, paper: ref('WP-9') },
      { ...FULL, joint_no: { text: '#N/A' } },
    ])
    expect(one).toMatchObject({
      ...{ is: 'differs', texts: { made_on: '#N/A', 'seals[1]': 'K-9', size: '400' } },
    })
    expect(full).toMatchObject({ is: 'same', texts: {}, kept: [{ path: 'paper', text: 'WP-9' }] })
    expect(tooMuch).toMatchObject({ is: 'refused', code: 'key_text' })
  })

  it('lets the person choose among several with the number', async () => {
    await put(desk, row('seal', { seal_no: 'K-014', owner: desk.at.them }))
    const [one, still] = await compared(desk, [{ ...FULL, 'seals[1]': ref('K-014') }, FULL])
    expect(one?.many).toEqual([expect.objectContaining({ path: 'seals[1]', text: 'K-014' })])
    expect(one?.many[0]?.ids).toHaveLength(2)
    expect(still).toMatchObject({ is: 'same', many: [] })
  })

  it('names one that is written almost alike or leaves a part out', async () => {
    const without: Cells = { ...FULL, piece: val(null) }
    const answers = await compared(desk, [{ ...FULL, joint_no: val('W-1') }, without])
    expect(answers[0]).toMatchObject({ is: 'new', similar: [{ id: at.joint, why: 'spelling' }] })
    expect(answers[1]).toMatchObject({ is: 'new', similar: [{ id: at.joint, why: 'no_part' }] })
  })
})

describe('what is no difference', () => {
  it('the order of several options', async () => {
    await put(desk, changed('joint', at.joint, 1, { shades: ['red', 'blue'] }))
    const answers = await compared(desk, [
      { ...FULL, shades: val(['blue', 'red']) },
      { ...FULL, shades: val(['blue']) },
    ])
    expect(kinds(answers)).toEqual(['same', 'differs'])
  })

  it('the capitals of a number it was found by before', async () => {
    await put(desk, changed('joint', at.joint, 1, { sheet: { id: at.other }, piece: null }))
    const [one] = await compared(desk, [{ ...FULL, joint_no: val('w01') }])
    if (one?.is !== 'differs') throw new Error(one?.is)
    expect(one.cells.map(({ path }) => path)).toEqual(['sheet', 'piece'])
  })

  it('a link or a company of blanks only', async () => {
    const [one] = await compared(desk, [{ ...FULL, paper: ref(''), firm: ref('  ') }])
    expect(one).toMatchObject({ is: 'same', kept: [], texts: {} })
  })

  it("and a number several had before is nobody's", async () => {
    const twin = randomUUID()
    await put(desk, changed('joint', at.joint, 1, { joint_no: 'W07' }))
    const link = { sheet: { id: at.sheet }, piece: { id: at.piece } }
    await put(desk, row('joint', { ...link, joint_no: 'W01', kind: 'red' }, twin))
    await put(desk, changed('joint', twin, 1, { joint_no: 'W08' }))
    expect(await compared(desk, [FULL])).toMatchObject([{ is: 'new' }])
  })
})

describe('a link that stands in for another', () => {
  const STOOD = randomUUID
  const lanes: Cells = { lane: ref('L-1'), joint_no: val('W05'), kind: val('red') }

  it('first without the sheet, then with it: the record is offered, whatever the file says', async () => {
    const [sheet, joint] = [STOOD(), STOOD()]
    await put(desk, row('sheet', { sheet_no: 'L-1' }, sheet))
    await put(
      desk,
      row(
        ...([
          'joint',
          { sheet: { id: sheet }, lane: { id: at.lane }, joint_no: 'W05', kind: 'red' },
        ] as const),
        joint,
      ),
    )
    const real: Cells = { ...lanes, sheet: ref('S-1') }
    const [one] = await compared(desk, [real])
    expect(one).toMatchObject({
      is: 'new',
      similar: [{ id: joint, why: 'stand_in', stoodIn: true, canWrite: true }],
    })
    const [chosen] = await compared(desk, [real], { as: joint })
    expect(chosen).toMatchObject({ is: 'differs', id: joint, cells: [{ path: 'sheet' }] })
    // written, and then the old file once more: its lane is not put over the sheet
    await put(desk, changed('joint', joint, 1, { sheet: { id: at.sheet } }))
    const [again] = await compared(desk, [lanes], { standIn: { sheet: 'lane' } })
    expect(again).toMatchObject({ is: 'same', id: joint })
  })

  it('first with the sheet, then without it', async () => {
    await put(desk, row('sheet', { sheet_no: 'L-1' }))
    const cells: Cells = { ...lanes, joint_no: val('W01') }
    const [one] = await compared(desk, [cells], { standIn: { sheet: 'lane' } })
    expect(one).toMatchObject({
      is: 'new',
      similar: [{ id: at.joint, why: 'stand_in', stoodIn: false }],
    })
    const [chosen] = await compared(desk, [cells], { standIn: { sheet: 'lane' }, as: at.joint })
    expect(chosen).toMatchObject({ is: 'same', id: at.joint })
  })

  it('does not put a piece of the lane on a record that has its real sheet by now', async () => {
    const [sheet, bare] = [STOOD(), STOOD()]
    await put(desk, row('sheet', { sheet_no: 'L-1' }, sheet))
    await put(
      desk,
      row('piece', { sheet: { id: sheet }, piece_no: 'p-01' }),
      row('piece', { sheet: { id: sheet }, piece_no: 'P-02' }),
      row(
        'joint',
        { sheet: { id: at.sheet }, lane: { id: at.lane }, joint_no: 'W06', kind: 'red' },
        bare,
      ),
    )
    const cells = (no: string, piece: string): Cells => ({
      ...{ ...lanes, joint_no: val(no), piece: ref(piece), size: val(4) },
    })
    const more = { standIn: { sheet: 'lane' } }
    // the same piece by its own number: only what is really another value is written
    const [one] = await compared(desk, [cells('W01', 'P-01')], { ...more, as: at.joint })
    expect(one).toMatchObject({ is: 'differs', cells: [{ path: 'size' }], locked: [], kept: [] })
    if (one?.is === 'differs') expect(one.cells).toHaveLength(1)
    // another one, and one where none stands, is not written and said
    const kept = [{ path: 'piece', text: 'P-02' }]
    const [other] = await compared(desk, [cells('W01', 'P-02')], { ...more, as: at.joint })
    expect(other).toMatchObject({ is: 'differs', cells: [{ path: 'size' }], kept })
    const [offered] = await compared(desk, [cells('W06', 'P-02')], more)
    expect(offered).toMatchObject({ is: 'new', similar: [{ id: bare, canWrite: true }] })
    const [empty] = await compared(desk, [cells('W06', 'P-02')], { ...more, as: bare })
    expect(empty).toMatchObject({ is: 'differs', cells: [{ path: 'size' }], kept })
  })

  it('asks about what the same upload has opened by itself, never together with others', async () => {
    const [sheet, joint] = [STOOD(), STOOD()]
    await put(desk, row('sheet', { sheet_no: 'L-1' }, sheet))
    const values = { sheet: { id: sheet }, lane: { id: at.lane }, joint_no: 'W05', kind: 'red' }
    const { operationId } = await put(desk, row('joint', values, joint))
    const cells = { ...lanes, sheet: val(at.sheet), joint_no: val('W05') }
    const goesOn = { runId: randomUUID() }
    const parts = { operationOf: () => Promise.resolve(operationId) }
    expect(await compared(desk, [cells], goesOn, parts)).toMatchObject([
      { is: 'new', similar: [{ id: joint, stoodIn: false }] },
    ])
    // for every other upload it may go with others, and so may one this upload has only changed
    const together = [{ is: 'new', similar: [{ id: joint, stoodIn: true }] }]
    expect(await compared(desk, [cells])).toMatchObject(together)
    const second = await put(desk, changed('joint', joint, 1, { size: 2 }))
    const later = { operationOf: () => Promise.resolve(second.operationId) }
    expect(await compared(desk, [cells], goesOn, later)).toMatchObject(together)
  })

  it('does not open again what was written before its other parts were mapped', async () => {
    const [piece, joint] = [randomUUID(), STOOD()]
    await put(desk, row('piece', { sheet: { id: at.sheet }, piece_no: 'P-09' }, piece))
    const values = { sheet: { id: at.sheet }, lane: { id: at.lane }, joint_no: 'W09', kind: 'red' }
    const { operationId } = await put(desk, row('joint', values, joint))
    const cells = { ...lanes, sheet: val(at.sheet), piece: val(piece), joint_no: val('W09') }
    const parts = { operationOf: () => Promise.resolve(operationId) }
    const [again] = await compared(desk, [cells], { runId: randomUUID() }, parts)
    expect(again).toMatchObject({ is: 'new', similar: [{ id: joint, stoodIn: false }] })
  })

  it('is one too where somebody wrote the lane for a sheet', async () => {
    const sheet = randomUUID()
    await put(desk, row('sheet', { sheet_no: 'L-1' }, sheet))
    const cells: Cells = { lane: ref('L-1'), sheet: ref('l-1'), joint_no: val('W01') }
    for (const holder of [ref('l-1'), val(sheet)])
      expect(await compared(desk, [{ ...cells, sheet: holder }])).toMatchObject([
        { is: 'new', similar: [{ id: at.joint, why: 'stand_in', stoodIn: false }] },
      ])
    // and it is not put over the real one
    expect(await compared(desk, [cells], { as: at.joint })).toMatchObject([
      { is: 'same', id: at.joint },
    ])
  })

  it('is refused when the definition says another one', async () => {
    await expect(compared(desk, [lanes], { standIn: { sheet: 'paper' } })).rejects.toThrow(
      'invalid_request',
    )
  })
})

describe('two that name each their own sheet (212)', () => {
  const NONE = { is: 'new', similar: [] }

  it('are two joints, and nothing is asked', async () => {
    await put(desk, row('piece', { sheet: { id: at.sheet }, piece_no: 'P-02' }))
    const lane = { lane: ref('L-1') }
    const answers = await compared(desk, [
      { ...FULL, ...lane, sheet: ref('S-2') },
      { ...FULL, ...lane, piece: ref('P-02') },
    ])
    expect(answers).toMatchObject([NONE, NONE])
  })

  it('stay new when the upload goes on after a break (X5)', async () => {
    const file = ['S-1', 'S-2'].flatMap((sheet) =>
      ['W70', 'W71'].map((no): Cells => ({
        ...{ lane: ref('L-1'), sheet: ref(sheet), joint_no: val(no), kind: val('red') },
      })),
    )
    expect(await compared(desk, file)).toMatchObject([NONE, NONE, NONE, NONE])
    const values = { lane: { id: at.lane }, sheet: { id: at.sheet }, kind: 'red' }
    await put(
      desk,
      row('joint', { ...values, joint_no: 'W70' }),
      row('joint', { ...values, joint_no: 'W71' }),
    )
    expect(await compared(desk, file)).toMatchObject([{ is: 'same' }, { is: 'same' }, NONE, NONE])
  })

  it('but one that only has the lane for a sheet is offered, by its piece too', async () => {
    const [sheet, piece, joint] = [randomUUID(), randomUUID(), randomUUID()]
    await put(desk, row('sheet', { sheet_no: 'L-1' }, sheet))
    await put(desk, row('piece', { sheet: { id: sheet }, piece_no: 'P-01' }, piece))
    await put(desk, row('piece', { sheet: { id: at.sheet }, piece_no: 'P-02' }))
    const values = { sheet: { id: sheet }, piece: { id: piece }, lane: { id: at.lane } }
    await put(desk, row('joint', { ...values, joint_no: 'W05', kind: 'red' }, joint))
    const real: Cells = { ...FULL, lane: ref('L-1'), joint_no: val('W05') }
    const [one, other, ...alike] = await compared(desk, [
      real,
      { ...real, piece: ref('P-02') },
      { ...real, joint_no: val('W-05') },
      { ...real, joint_no: val('W5') },
      { ...real, joint_no: val('W6') },
    ])
    const offered = (stoodIn: boolean): object => ({
      ...{ is: 'new', similar: [{ id: joint, why: 'stand_in', stoodIn }] },
    })
    expect(one).toMatchObject(offered(true))
    expect(other).toMatchObject(NONE)
    // written in another way it is asked for on its own
    expect(alike).toMatchObject([offered(false), offered(false), NONE])
  })
})

describe('what is only being opened', () => {
  const [sheet, other] = [randomUUID(), randomUUID()]
  const [piece, twin] = [randomUUID(), randomUUID()]
  const opens = [
    { type: 'piece', id: piece, key: { sheet, piece_no: 'P-77' } },
    { type: 'piece', id: twin, key: { sheet: other, piece_no: 'P-77' } },
    { type: 'sheet', id: sheet, key: { sheet_no: 'S-8' } },
    { type: 'sheet', id: other, key: { sheet_no: 'S-9' } },
  ]

  it('is found by its number on what the row names', async () => {
    const answers = await compared(
      desk,
      [
        { ...FULL, sheet: ref('s-8'), piece: ref(' p-77 ') },
        { ...FULL, sheet: ref('S-9'), piece: ref('P-77') },
        { ...FULL, sheet: ref('S-9'), piece: ref('P-78') },
      ],
      { opens },
    )
    expect(answers).toMatchObject([
      { is: 'new', links: { sheet, piece } },
      { is: 'new', links: { sheet: other, piece: twin } },
      { is: 'refused', code: 'key_text' },
    ])
  })

  it('and not where two have the number', async () => {
    const again = { ...opens[0], id: randomUUID() } as (typeof opens)[0]
    const cells = { ...FULL, sheet: ref('S-8'), piece: ref('P-77') }
    const [one] = await compared(desk, [cells], { opens: [...opens, again] })
    expect(one).toMatchObject({ is: 'refused', code: 'key_text' })
  })

  it('is looked for once, however much is opened', async () => {
    const many = Array.from({ length: 6000 }, (_v, n) => n).flatMap((n) => {
      const id = randomUUID()
      return [
        { type: 'sheet', id, key: { sheet_no: `N-${String(n)}` } },
        { type: 'piece', id: randomUUID(), key: { sheet: id, piece_no: 'P-01' } },
      ]
    })
    const cells = Array.from({ length: 400 }, (_v, n): Cells => ({
      ...{ ...FULL, sheet: ref(`N-${String(n)}`), piece: ref('P-01') },
    }))
    const from = performance.now()
    const answers = await compared(desk, cells, { opens: many })
    const took = performance.now() - from
    expect(new Set(kinds(answers))).toEqual(new Set(['new']))
    // each row beside each that is opened took over ten seconds
    expect(took).toBeLessThan(5000)
  })
})

describe('whose a record is', () => {
  const OTHER: Cells = { ...FULL, joint_no: val('W30'), size: val(3) }
  beforeEach(async () => {
    const link = { sheet: { id: at.sheet }, piece: { id: at.piece }, kind: 'red' }
    await put(desk, row('joint', { ...link, joint_no: 'W30', firm: desk.at.them }))
  })

  it('is told where the file does not say it, so that one answer is not taken for two companies', async () => {
    const { us, them } = desk.at
    const NEW: Cells = { ...FULL, joint_no: val('W99') }
    const answers = await compared(desk, [FULL, OTHER, { ...NEW, firm: ref('us') }])
    expect(answers).toMatchObject([
      { is: 'same', party: us },
      { is: 'differs', party: them },
      { is: 'new', party: us },
    ])
    // the record as it stands, whatever the file would make of it
    expect(await compared(desk, [{ ...FULL, firm: val(them) }])).toMatchObject([
      { is: 'differs', cells: [{ path: 'firm' }], party: us },
    ])
    const own = await as('own_loader', them)
    const mine: Cells = { sheet: ref('S-1'), joint_no: val('W99'), kind: val('red') }
    expect(await compared(own, [mine])).toMatchObject([{ is: 'new', party: them }])
  })

  it('is not told to whoever does not see it, of no record and of no row', async () => {
    const blind = await as('no_firm')
    const answers = await compared(blind, [FULL, OTHER, { ...FULL, joint_no: val('W99') }])
    expect(answers).toMatchObject([
      { is: 'same', party: null },
      { is: 'differs', party: null },
      { is: 'new', party: null },
    ])
    for (const id of [desk.at.us, desk.at.them]) expect(JSON.stringify(answers)).not.toContain(id)
  })
})

describe('what the person does not see is not there', () => {
  const same = async (who: Desk, a: Cells, b: Cells, more = {}): Promise<string> => {
    const [one, other] = [await compared(who, [a], more), await compared(who, [b], more)]
    expect(JSON.stringify(one)).toBe(JSON.stringify(other))
    return JSON.stringify(one)
  }

  it('a company of others and none at all, by its name and by its id', async () => {
    const mine = { sheet: { id: at.sheet }, joint_no: 'W30', kind: 'red', firm: desk.at.them }
    await put(desk, row('joint', mine))
    const helper = await as('helper', desk.at.them)
    const base: Cells = { sheet: ref('S-1'), joint_no: val('W30') }
    for (const cells of [base, { ...base, joint_no: val('W99') }]) {
      const said = await same(
        helper,
        { ...cells, firm: ref('us') },
        { ...cells, firm: ref('Nobody') },
      )
      expect(said).not.toContain(desk.at.us)
      await same(helper, { ...cells, firm: val(desk.at.us) }, { ...cells, firm: val(randomUUID()) })
    }
    // their own they may name, and whoever sees every company may name each
    expect(await compared(helper, [{ ...base, firm: ref('TH|em') }])).toMatchObject([
      { is: 'same', links: { firm: desk.at.them } },
    ])
    const viewer = await as('viewer')
    expect((await compared(viewer, [{ ...base, firm: ref('us') }]))[0]?.links['firm']).toBe(
      desk.at.us,
    )
  })

  it('an id of a hidden link, and a link to what they do not see', async () => {
    const opener = await as('opener')
    const [hidden] = await compared(opener, [{ ...FULL, paper: val(at.paper) }])
    const cells = { ...FULL, nothing: val(at.paper) } as Partial<Record<string, Cells[string]>>
    delete cells['paper']
    const [none] = await compared(opener, [cells as Cells])
    expect(JSON.stringify(hidden).replace('paper', '?')).toBe(
      JSON.stringify(none).replace('nothing', '?'),
    )
    const mine = { sheet: { id: at.sheet }, joint_no: 'W30', kind: 'red', firm: desk.at.them }
    await put(desk, row('joint', mine))
    const helper = await as('helper', desk.at.them)
    const base: Cells = { sheet: ref('S-1'), joint_no: val('W30') }
    await same(helper, { ...base, paper: val(at.paper) }, { ...base, paper: val(randomUUID()) })
  })

  it('a record of others by the number it had', async () => {
    // they see the sheet by a joint of their own
    const mine = { sheet: { id: at.sheet }, joint_no: 'W40', kind: 'red', firm: desk.at.them }
    await put(desk, row('joint', mine))
    await put(desk, changed('joint', at.joint, 1, { piece: null }))
    await put(desk, changed('joint', at.joint, 2, { joint_no: 'W07' }))
    const own = await as('own_loader', desk.at.them)
    const base: Cells = { sheet: ref('S-1'), kind: val('red') }
    const said = await same(
      own,
      { ...base, joint_no: val('W01') },
      { ...base, joint_no: val('W99') },
    )
    expect(said).toContain('"similar":[]')
  })

  it('a record of others in the bin, and their own is', async () => {
    const mine = { sheet: { id: at.sheet }, joint_no: 'W30', kind: 'red', firm: desk.at.them }
    const theirs = { ...mine, joint_no: 'W31', firm: desk.at.us }
    const ids = [randomUUID(), randomUUID()] as const
    await put(
      desk,
      row('joint', mine, ids[0]),
      row('joint', theirs, ids[1]),
      // they see the sheet by it
      row('joint', { ...mine, joint_no: 'W40' }),
    )
    await put(desk, erased('joint', ids[0], 1), erased('joint', ids[1], 1))
    const own = await as('own_loader', desk.at.them)
    const base: Cells = { sheet: ref('S-1'), kind: val('red') }
    expect(await compared(own, [{ ...base, joint_no: val('W30') }])).toMatchObject([
      { is: 'binned' },
    ])
    await same(own, { ...base, joint_no: val('W31') }, { ...base, joint_no: val('W99') })
  })

  it('a link that stands there: nothing is written over it, and its text is not taken', async () => {
    const mine = { sheet: { id: at.sheet }, joint_no: 'W30', kind: 'red', firm: desk.at.them }
    await put(
      desk,
      row('paper', { paper_no: 'WP-2', owner: desk.at.them }),
      row('joint', { ...mine, paper: { id: at.paper } }),
    )
    const helper = await as('helper', desk.at.them)
    const base: Cells = { sheet: ref('S-1'), joint_no: val('W30') }
    const answers = await compared(helper, [
      { ...base, paper: ref('WP-2') },
      { ...base, paper: ref('WP-9') },
    ])
    expect(answers).toMatchObject([
      { is: 'differs', cells: [], locked: ['paper'] },
      { is: 'same', texts: {}, kept: [{ path: 'paper', text: 'WP-9' }] },
    ])
  })

  it('a record of others, by its number, as a choice, as a link and beside', async () => {
    const values = { sheet: { id: at.sheet }, joint_no: 'W30', kind: 'red', firm: desk.at.them }
    await put(desk, row('joint', values))
    await put(desk, row('joint', { ...values, firm: desk.at.us, joint_no: 'W01' }))
    const helper = await as('helper', desk.at.them)
    const OWN: Cells = { sheet: ref('S-1'), joint_no: val('W01') }
    const answers = await compared(helper, [
      OWN,
      { ...OWN, joint_no: val('W99') },
      { ...OWN, joint_no: val('W-1') },
    ])
    expect(kinds(answers)).toEqual(['refused', 'refused', 'refused'])
    expect(answers[0]).toMatchObject({ code: 'no_create' })
    const [there, never, alike] = answers.map((one) => ({ ...one, row: 0 }))
    expect(there).toEqual(never)
    expect(alike).toEqual(never)
    for (const id of [at.joint, randomUUID()])
      expect(await compared(helper, [OWN], { as: id })).toEqual([
        expect.objectContaining({ is: 'refused', code: 'not_found', fields: [] }),
      ])
  })

  it('a paper of others and none at all: the same answer but for the text (X41)', async () => {
    const mine = randomUUID()
    const link = { sheet: { id: at.sheet }, joint_no: 'W30', kind: 'red', firm: desk.at.them }
    await put(desk, row('joint', link, mine))
    const helper = await as('helper', desk.at.them)
    const cells = (paper: string): Cells => ({
      ...{ sheet: ref('S-1'), joint_no: val('W30'), paper: ref(paper) },
    })
    const said = await Promise.all(
      ['WP-1', 'WP-8'].map(async (paper) =>
        JSON.stringify(await compared(helper, [cells(paper)])).replaceAll(paper, 'WP'),
      ),
    )
    expect(said[0]).toContain('WP')
    expect(said[0]).toBe(said[1])
  })

  it('a hidden field, and one that is none', async () => {
    const reader = await as('no_bin')
    const [hidden] = await compared(reader, [{ ...FULL, secret: val('y') }])
    const [none] = await compared(reader, [{ ...FULL, nothing: val('y') }])
    const text = (one: unknown): string => JSON.stringify(one).replace(/secret|nothing/u, '?')
    expect(hidden?.is).toBe('refused')
    expect(text(hidden)).toBe(text(none))
  })

  it('the bin', async () => {
    await put(desk, erased('joint', at.joint, 1))
    expect(await compared(desk, [FULL])).toMatchObject([{ is: 'binned', key: 'S-1|P-01|W01' }])
    const [seen, never] = await compared(await as('no_bin'), [
      FULL,
      { ...FULL, joint_no: val('W99') },
    ])
    expect({ ...seen, row: 0 }).toEqual({ ...never, row: 0 })
    expect(seen?.is).toBe('new')
  })

  it('but one that went with an upload that was undone is new', async () => {
    const { operationId } = await put(desk, erased('joint', at.joint, 1))
    const upload = randomUUID()
    const { accountId, projectId } = desk.at
    await db.owner.query(
      `insert into operation (id, account_id, project_id, kind, actor_id, created_by)
       values ($1, $2, $3, 'import', $4, $4)`,
      [upload, accountId, projectId, desk.who.userId],
    )
    await db.owner.query('alter table operation disable trigger user')
    await db.owner.query(
      `update operation set kind = 'revert', reverts_operation_id = $1 where id = $2`,
      [upload, operationId],
    )
    await db.owner.query('alter table operation enable trigger user')
    expect(kinds(await compared(desk, [FULL]))).toEqual(['new'])
  })
})

describe('rights', () => {
  it('locks what is closed on the row only, whatever stands there', async () => {
    const values = { sheet: { id: at.sheet }, kind: 'red', outcome: 'a' }
    await put(
      desk,
      row('joint', { ...values, joint_no: 'W30', firm: desk.at.them }),
      row('joint', { ...values, joint_no: 'W31', firm: desk.at.us }),
    )
    const both = { ...desk, who: await db.person(desk.at, ['opener', 'helper'], desk.at.them) }
    const cells = (no: string, outcome: string): Cells => ({
      ...{ sheet: ref('S-1'), joint_no: val(no), outcome: val(outcome) },
    })
    expect(
      await compared(both, [cells('W30', 'b'), cells('W31', 'b'), cells('W31', 'a')]),
    ).toMatchObject([
      { is: 'differs', cells: [{ path: 'outcome' }], locked: [] },
      { is: 'differs', cells: [], locked: ['outcome'] },
      { is: 'differs', cells: [], locked: ['outcome'] },
    ])
  })

  it('does not put two halves of an upload together', async () => {
    const who = await db.person(desk.at, ['half_import', 'half_write'])
    const answers = await compared({ ...desk, who }, [
      { ...FULL, size: val(3) },
      { ...FULL, joint_no: val('W50') },
    ])
    expect(answers).toMatchObject([
      { is: 'refused', code: 'closed' },
      { is: 'refused', code: 'no_create' },
    ])
  })

  it('says of one that is alike whether its number could be written', async () => {
    const values = { sheet: { id: at.sheet }, joint_no: 'W60', kind: 'red' }
    await put(desk, row('joint', { ...values, firm: desk.at.them }))
    const without: Cells = { ...FULL, piece: val(null) }
    const file: Cells[] = [
      // the number is written otherwise; a part of it is empty and stays; a part is filled
      { ...FULL, joint_no: val('W-1') },
      without,
      { ...FULL, joint_no: val('W60') },
    ]
    const said = async (who: Desk, parts = {}): Promise<unknown> =>
      (await compared(who, file, {}, parts)).map((one) =>
        one.is === 'new' ? one.similar.map(({ canWrite }) => canWrite) : one.is,
      )
    expect(await said(desk)).toEqual([[true], [true], [true]])
    expect(await said(await as('renamed_by_others'))).toEqual([[false], [true], [false]])
    // an empty place needs nobody's yes
    expect(await said(desk, { mayReplace: () => false })).toEqual([[false], [true], [true]])
    // opens every one and changes those of one company
    const both = { ...desk, who: await db.person(desk.at, ['opener', 'helper'], desk.at.them) }
    expect(await said(both)).toEqual([[false], [false], [true]])
  })

  it('opens nothing where the person or the entry may not', async () => {
    const cells: Cells = { sheet: ref('S-1'), joint_no: val('W50'), kind: val('red') }
    const helper = await as('helper', desk.at.us)
    expect(await compared(helper, [cells])).toMatchObject([{ is: 'refused', code: 'no_create' }])
    expect(await compared(desk, [cells], { importId: 'joints_only' })).toMatchObject([
      { is: 'refused', code: 'no_create' },
    ])
  })

  it('is closed for whoever may not change it, and the same all the same', async () => {
    const viewer = await as('viewer')
    const answers = await compared(viewer, [FULL, { ...FULL, size: val(3) }])
    expect(answers).toMatchObject([{ is: 'same' }, { is: 'refused', code: 'closed' }])
  })

  it('locks a value another one has to agree to, and leaves the empty place open (X47)', async () => {
    const mayReplace = (_access: unknown, _type: string, path: string): boolean => path !== 'kind'
    const cells = { ...FULL, kind: val('blue'), size: val(3) }
    const [one] = await compared(desk, [cells], {}, { mayReplace })
    expect(one).toMatchObject({ is: 'differs', locked: ['kind'], cells: [{ path: 'size' }] })
    const [same] = await compared(desk, [FULL], {}, { mayReplace: () => false })
    expect(same?.is).toBe('same')
  })
})

it('says which cells of an upload somebody changed since (X5)', async () => {
  const { operationId } = await put(desk, changed('joint', at.joint, 1, { size: 2, outcome: 'a' }))
  await put(desk, changed('joint', at.joint, 2, { size: 3, kind: 'blue' }))
  const cells = { ...FULL, size: val(2), outcome: val('b') }
  const parts = { operationOf: () => Promise.resolve(operationId) }
  const [one] = await compared(desk, [cells], { runId: randomUUID() }, parts)
  if (one?.is !== 'differs') throw new Error(one?.is)
  expect(one.cells.map(({ path, changedSince }) => [path, changedSince])).toEqual([
    ['kind', false],
    ['size', true],
    ['outcome', false],
  ])
  await expect(compared(desk, [cells], { runId: randomUUID() })).rejects.toThrow('not_found')
})

describe('numbers of made-up lists, beside what is worked out by hand (X13, X15)', () => {
  it.each([1, 2, 3, 4])('world %i', async (seed) => {
    let state = seed * 7919
    const pick = <T>(all: readonly T[]): T => {
      state = (state * 48271) % 2147483647
      const one = all[state % all.length]
      if (one === undefined) throw new Error('nothing to pick from')
      return one
    }
    const sheets = { 'S-1': at.sheet, 'S-2': at.other }
    const names = Object.keys(sheets) as (keyof typeof sheets)[]
    const numbers = ['A1', 'A2', 'B3', 'B4', 'C5', 'C6']
    interface There {
      readonly id: string
      version: number
      now: string
      before: string | null
      size: number
    }
    const there: There[] = []
    for (const sheet of names)
      for (const no of numbers.slice(0, 4)) {
        const one = {
          id: randomUUID(),
          version: 1,
          now: `${sheet} ${no}`,
          before: null,
          size: pick([1, 2]),
        }
        const link = { id: sheets[sheet] }
        await put(
          desk,
          row('joint', { sheet: link, joint_no: no, kind: 'red', size: one.size }, one.id),
        )
        there.push(one)
      }
    for (const one of there.filter((_one, n) => n % 4 === seed % 4)) {
      const [sheet = ''] = one.now.split(' ')
      await put(desk, changed('joint', one.id, 1, { joint_no: `Z${String(seed)}` }))
      Object.assign(one, { version: 2, before: one.now, now: `${sheet} Z${String(seed)}` })
    }
    const file = Array.from({ length: 40 }, () => {
      const [sheet, no, size] = [pick(names), pick(numbers), pick([1, 2, null])]
      return { sheet, no, size, isLoose: pick([true, false]) }
    })
    const expected = file.map(({ sheet, no, size, isLoose }) => {
      const number = `${sheet} ${no}`
      // 'A-1' is another number than A1, and looks like it
      const [own, once] = isLoose
        ? [undefined, undefined]
        : [there.find(({ now }) => now === number), there.find(({ before }) => before === number)]
      const found = own ?? once
      if (found === undefined) {
        const like = isLoose ? there.filter(({ now }) => now === number) : []
        return { is: 'new', similar: like.map(({ id }) => ({ id, why: 'spelling' })) }
      }
      const paths = [
        ...(own === undefined ? ['joint_no'] : []),
        ...(size !== null && size !== found.size ? ['size'] : []),
      ]
      const said = { id: found.id, version: found.version }
      return paths.length === 0
        ? { is: 'same', ...said }
        : { is: 'differs', ...said, cells: paths.map((path) => ({ path })) }
    })
    const cells = file.map(({ sheet, no, size, isLoose }): Cells => ({
      sheet: ref(pick([sheet, sheet.toLowerCase()])),
      joint_no: val(isLoose ? `${no.slice(0, 1)}-${no.slice(1)}` : no),
      ...{ kind: val('red'), size: val(size) },
    }))
    expect(await compared(desk, cells)).toMatchObject(expected)
  })
})
