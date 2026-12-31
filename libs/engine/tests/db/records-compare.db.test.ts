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

  it('is refused when the definition says another one', async () => {
    await expect(compared(desk, [lanes], { standIn: { sheet: 'paper' } })).rejects.toThrow(
      'invalid_request',
    )
  })
})

describe('what the person does not see is not there', () => {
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
