// What is told of a value that waits for a yes (decision 0034 §7), against a real database: where it stands today, who
// asked, for whom, out of which file, and that nobody learns of one that is not for them.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PROPOSALS_PAGE } from '../../src/index.ts'
import type { ProposalsAsked, ToldProposal } from '../../src/index.ts'
import { asking, handsOf, PROPOSAL_DEFINITION } from './proposals-world.ts'
import { openWriteDatabase } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let at: WriteProject
let main: Writer
/** Two of one company, and one of another. */
let ours: Writer
let colleague: Writer
let theirs: Writer
let hands: ReturnType<typeof handsOf>
beforeAll(async () => {
  db = await openWriteDatabase(PROPOSAL_DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  main = await db.person(at, ['main'], null)
  ours = await db.person(at, ['sub'], at.us)
  colleague = await db.person(at, ['sub'], at.us)
  theirs = await db.person(at, ['sub'], at.them)
  hands = handsOf(db, at, main.userId)
})

const list = async (who: Writer, asked?: ProposalsAsked): Promise<readonly ToldProposal[]> =>
  (await db.write(at, who, asking(asked)))?.proposals ?? []
const sheet = (data: object = {}, holder: string | null = at.us): Promise<string> =>
  hands.record('sheet', { holder, data, no: `S-${randomUUID()}` })
const ask = (recordId: string, more: object = {}): Promise<string> =>
  hands.propose({ recordId, askedBy: ours.userId, partyId: at.us, ownerThen: at.us, ...more })

describe('where it stands today', () => {
  it('a place that is as it was can be decided; one that was written since is told as changed', async () => {
    const id = await sheet({ seal: '2026-01-01', tests: { left: { paper: 'A' } } })
    await ask(id, { before: '2026-01-01', value: null })
    await ask(id, { path: 'left.paper', before: 'B', value: 'C' })
    await ask(id, { path: 'right.paper', value: 'D' })
    const told = (await list(main)).map(({ path, before, value, now, isChanged }) => [
      ...[path, before, value, now, isChanged],
    ])
    expect(told).toEqual([
      ['left.paper', 'B', 'C', 'A', true],
      ['right.paper', null, 'D', null, false],
      ['seal', '2026-01-01', null, '2026-01-01', false],
    ])
  })
  it('a value the field of today cannot hold is not taken for the wish to empty it', async () => {
    const id = await sheet()
    await ask(id, { value: 'no day' })
    expect(await list(main)).toMatchObject([{ value: null, isUnreadable: true }])
  })
  it('of a place the definition has no more nothing is told', async () => {
    await ask(await sheet(), { path: 'middle.paper' })
    expect(await list(main)).toEqual([])
  })
})

describe('who is told', () => {
  it('the whole company that asked, and only whoever asked may take it back', async () => {
    const id = await ask(await sheet())
    expect(await list(ours)).toMatchObject([{ id, canWithdraw: true, canDecide: false }])
    expect(await list(colleague)).toMatchObject([{ id, canWithdraw: false, canDecide: false }])
  })
  it('another company that sees the record learns nothing of it', async () => {
    const recordId = await sheet()
    await db.owner.query('update record set second_party_id = $2 where id = $1', [
      ...[recordId, at.them],
    ])
    const id = await ask(recordId)
    expect(await list(theirs)).toEqual([])
    expect(await list(theirs, { recordIds: [recordId] })).toEqual([])
    // and to go on from it is to go on from nothing
    expect(await db.write(at, theirs, asking({ after: id }))).toBeNull()
    expect(await db.write(at, theirs, asking({ after: randomUUID() }))).toBeNull()
  })
  it('two who work for no company are not colleagues by that, nor is who only looks', async () => {
    const engineer = await db.person(at, ['site'], null)
    const other = await db.person(at, ['site'], null)
    const onlooker = await db.person(at, ['onlooker'], null)
    await ask(await sheet(), { askedBy: engineer.userId, partyId: null })
    expect(await list(engineer)).toHaveLength(1)
    expect(await list(other)).toEqual([])
    expect(await list(onlooker)).toEqual([])
  })
  it('whoever asked does not see it on a record that is another company’s by now; who decides is told so', async () => {
    const recordId = await sheet()
    await ask(recordId)
    expect(await list(main)).toMatchObject([{ moved: null, party: { id: at.us } }])
    await db.owner.query('update record set party_id = $2 where id = $1', [recordId, at.them])
    expect(await list(ours)).toEqual([])
    expect(await list(theirs)).toEqual([])
    expect(await list(main)).toMatchObject([{ moved: { party: { id: at.them } } }])
  })
})

describe('by whom', () => {
  it('whoever asked is told that somebody of another company said no, and why', async () => {
    await ask(await sheet(), { status: 'rejected', decidedBy: main.userId, note: 'no report' })
    const no = { status: 'rejected', note: 'no report', canDecide: false, canWithdraw: false }
    expect(await list(ours)).toMatchObject([
      { ...no, askedBy: { id: ours.userId }, decidedBy: { other: true } },
    ])
    expect(await list(main)).toMatchObject([
      { ...no, askedBy: { id: ours.userId }, decidedBy: { id: main.userId } },
    ])
  })
  it('whoever closed it for the same company is told by name there, as they worked that day', async () => {
    const closed = { status: 'withdrawn', decidedBy: colleague.userId }
    await ask(await sheet(), { ...closed, decidedFor: at.us })
    expect(await list(ours)).toMatchObject([{ decidedBy: { id: colleague.userId } }])
    expect(await list(main)).toMatchObject([{ decidedBy: { id: colleague.userId } }])
  })
  it.each([
    ['another company', () => at.them],
    ['no company', () => null],
  ])('whoever closed it for %s is somebody else', async (_of, firm) => {
    const closed = { status: 'withdrawn', decidedBy: colleague.userId }
    await ask(await sheet(), { ...closed, decidedFor: firm() })
    expect(await list(ours)).toMatchObject([{ decidedBy: { other: true } }])
  })
  it('the file has a name for who uploaded it, and for who may import for every company', async () => {
    const runId = await hands.run('firm.xlsx', ours.userId)
    await ask(await sheet(), { runId })
    expect(await list(ours)).toMatchObject([{ upload: { runId, fileName: 'firm.xlsx' } }])
    // `main` says yes to it and imports nothing
    expect(await list(main)).toMatchObject([{ upload: { runId, fileName: null } }])
    expect(await list(colleague)).toMatchObject([{ upload: { runId, fileName: null } }])
  })
})

it('comes page by page, by the numbers of the records, and goes on from one that was decided since', async () => {
  const count = PROPOSALS_PAGE + 30
  const runId = await hands.run('firm.xlsx', ours.userId)
  const half = count / 2
  for (let n = 0; n < half; n += 1) {
    const id = await hands.record('sheet', { holder: at.us, no: String(n).padStart(4, '0') })
    await ask(id, { runId })
    await ask(id, { path: 'left.paper' })
  }
  const first = await db.write(at, main, asking({ status: 'open' }))
  expect([first?.proposals.length, first?.hasMore]).toEqual([PROPOSALS_PAGE, true])
  const after = first?.proposals.at(-1)?.id ?? ''
  await db.owner.query(
    `update value_proposal set status = 'rejected', decided_by = $2, decided_at = now() where id = $1`,
    [after, main.userId],
  )
  const rest = await db.write(at, main, asking({ status: 'open', after }))
  expect([rest?.proposals.length, rest?.hasMore]).toEqual([30, false])
  const keys = [...(first?.proposals ?? []), ...(rest?.proposals ?? [])].map((p) => p.recordKey)
  expect(keys).toEqual(keys.toSorted())
  expect((await list(main, { runId, status: 'open' })).length).toBeLessThanOrEqual(half)
})
