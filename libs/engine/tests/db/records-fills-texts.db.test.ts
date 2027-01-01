// A rule writes nothing where a text stands that does not fit the field (decision 0034 §4a): in the write that changes
// what it looks up by, when that is undone, and when the rules are put to the records that stand.
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { FILLED_DEFINITION, RULE } from '../records/filled-types.ts'
import { change } from '../support.ts'
import { brokenIn, filledProject, openFilledDatabase, stayed } from './filled-world.ts'
import type { FilledProject } from './filled-world.ts'
import { recordOf } from './write-checks.ts'
import { row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

const WORD = { tr: 'x', en: 'x' }
let db: WriteDatabase
let p: FilledProject
beforeAll(async () => {
  db = await openFilledDatabase()
})
afterAll(() => db.close())
beforeEach(async () => {
  p = await filledProject(db)
  await p.norm({ size_min: 2, rates: { w1: { percent: 10 }, w2: { percent: 20 } }, flat: 7 })
})

const SHARE = { 'w1.share': '?' }
const TEXTS = { ...SHARE, flat: '%%' }
const textsOf = async (id: string): Promise<unknown> =>
  (await recordOf(db.owner, id)).data['$text'] ?? {}
/** Changes a record as it stands, with texts beside. */
async function write(id: string, changes: JsonObject, texts = {}): Promise<string> {
  const { type, version } = await recordOf(db.owner, id)
  return p.did([{ op: 'update', type, id, version, changes, texts }])
}

it('writes the other places, on opening and on a change', async () => {
  const one = { ...row('seam', { seam_no: 'T1', size: 4 }), texts: TEXTS }
  await p.did([one])
  expect(await p.state(one.id)).toBe('size 4 | w2 20 N-1')
  await write(one.id, { size: 1 })
  expect(await p.state(one.id)).toBe('size 1')
  await write(one.id, { size: 5 })
  expect(await p.state(one.id)).toBe('size 5 | w2 20 N-1')
  expect(await textsOf(one.id)).toEqual(TEXTS)
  expect(await brokenIn(db, p.at)).toEqual([])
})

it('brings nothing back over a text when the change of a criterion is undone', async () => {
  const id = await p.seam({ size: 4 })
  expect(await p.state(id)).toBe('size 4 | flat 7 N-1 | w1 10 N-1 | w2 20 N-1')
  const shrunk = await write(id, { size: 1 })
  expect(await p.state(id)).toBe('size 1 | flat 100 -')
  await write(id, {}, SHARE)
  const undone = await p.undo(shrunk)
  expect(await p.state(id)).toBe('size 4 | flat 7 N-1 | w2 20 N-1')
  expect(await textsOf(id)).toEqual(SHARE)
  expect(stayed.get(undone)).toContain('changed')
  expect(await brokenIn(db, p.at)).toEqual([])
})

it('gives nothing new over a text when an undoing makes the rule ask again', async () => {
  const id = await p.seam({ size: 1 })
  const grown = await write(id, { size: 4 })
  const back = await p.undo(grown)
  await write(id, {}, SHARE)
  await p.undo(back)
  expect(await p.state(id)).toBe('size 4 | flat 7 N-1 | w2 20 N-1')
  expect(await textsOf(id)).toEqual(SHARE)
})

it('is not waiting for the rules: what stands under a text is not counted, before and after they are put', async () => {
  const one = { ...row('seam', { seam_no: 'T2', size: 4 }), texts: TEXTS }
  await p.did([one])
  expect(await p.count()).toBe('seam 0 kept 0')
  expect(await p.apply()).toBe('nothing')
  // the others are, and the text stays beside them
  await p.norm({ size_min: 3, rates: { w1: { percent: 11 }, w2: { percent: 21 } }, flat: 8 })
  expect(await p.count()).toBe('seam 1 kept 0')
  await p.apply()
  expect(await p.count()).toBe('seam 0 kept 0')
  expect(await textsOf(one.id)).toEqual(TEXTS)
})

it('is not asked because somebody approves a doubtful value (§4c)', async () => {
  // a rule that any change of a value makes run
  const always = { ...RULE, on: ['create', 'update'] }
  const many = {
    ...{ id: 'many', module: 'jobs', label: WORD, message: WORD },
    record_type: 'seam',
  }
  const warns = { ...many, on: ['create'], else: 'warn', check: { field: 'size', lt: 3 } }
  const own = await openFilledDatabase(
    change(FILLED_DEFINITION, { at: ['rules'], set: [always, warns] }),
  )
  try {
    const project = await filledProject(own)
    const id = await project.seam({ size: 4 })
    const empty = await project.state(id)
    await project.norm({ size_min: 2, rates: { w1: { percent: 10 } }, flat: 7 })
    const approves = { rule: 'many', path: 'size', approved: true }
    await project.did([{ op: 'update', type: 'seam', id, version: 1, changes: {}, approves }])
    expect((await recordOf(own.owner, id)).data).toHaveProperty('$ok')
    expect(await project.state(id)).toBe(empty)
    // the next value that is written does ask it
    await project.did([{ op: 'update', type: 'seam', id, version: 2, changes: { size: 5 } }])
    expect(await project.state(id)).not.toBe('size 5')
    expect(await project.state(id)).toContain('w1 10')
  } finally {
    await own.close()
  }
})
