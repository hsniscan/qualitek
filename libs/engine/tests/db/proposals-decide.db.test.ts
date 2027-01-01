// The yes and the no to values that wait (decision 0034 §7): what is written, what stays waiting and why, the same
// request again, and what becomes of it all when it is undone. Expected by hand.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  acceptProposals,
  groupProposals,
  listProposals,
  readHistory,
  rejectProposals,
} from '../../src/index.ts'
import type { Accepted, ProposalsAsked, RecordHistory, Rejected } from '../../src/index.ts'
import { ASKING_DEFINITION, askingIn, filed } from './asking-world.ts'
import type { Asking } from './asking-world.ts'
import { openWriteDatabase, undoing } from './write-world.ts'
import type { WriteDatabase, Work, Writer } from './write-world.ts'

let db: WriteDatabase
let here: Asking
/** Of another company. */
let others: Writer
beforeAll(async () => {
  db = await openWriteDatabase(ASKING_DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  here = await askingIn(db)
  others = await db.person(here.at, ['sub'], here.at.them)
})

const reading = <T>(
  who: Writer,
  work: (
    tx: Parameters<Work<T>>[0],
    writer: Parameters<Work<T>>[1],
    grant: Parameters<typeof acceptProposals>[2],
  ) => Promise<T>,
): Promise<T> =>
  db.write(here.at, who, (tx, writer) => {
    const grant = writer.access.record('crate', 'read')
    if (grant === null) throw new Error('reads no crates')
    return work(tx, writer, grant)
  })
const accept = (
  ids: readonly string[],
  { who = here.main, requestId = randomUUID() }: { who?: Writer; requestId?: string } = {},
): Promise<Accepted> =>
  reading(who, (tx, writer, grant) =>
    acceptProposals(tx, writer, grant, { requestId, person: who.userId, ids }),
  )
const reject = (ids: readonly string[], who = here.main, note?: string): Promise<Rejected> =>
  reading(who, (tx, writer, grant) =>
    rejectProposals(tx, writer, grant, { person: who.userId, ids, note }),
  )
type Yes = Extract<Accepted, { outcome: 'accepted' }>
const yes = (told: Accepted): Yes => {
  if (told.outcome !== 'accepted') throw new Error(told.outcome)
  return told
}
const codes = (told: Accepted | Rejected): readonly string[] =>
  'skipped' in told ? told.skipped.map(({ code }) => code) : [told.outcome]
/** Place -> the id of what waits there. */
const waiting = async (recordId: string): Promise<Record<string, string>> =>
  Object.fromEntries(
    (await here.kept())
      .filter((one) => one.recordId === recordId && one.status === 'open')
      .map(({ path, id }) => [path, id]),
  )
const list = (who: Writer, asked: ProposalsAsked): ReturnType<typeof listProposals> =>
  reading(who, (tx, writer, grant) => listProposals(tx, writer, grant, asked))
const only = async (who = here.main, side: 'decide' | 'own' = 'decide'): Promise<object> => {
  const found = (await list(who, { side }))?.proposals ?? []
  if (found[0] === undefined || found.length > 1) throw new Error(String(found.length))
  return found[0]
}
/** A record with a value, and what `sub` asks for there. */
const asked = async (
  values: object,
  changes: object,
): Promise<[string, Record<string, string>]> => {
  const id = await here.crate(values)
  await here.write(here.sub, id, changes)
  return [id, await waiting(id)]
}
const upload = async (who: Writer, rows: Parameters<Asking['up']['send']>[3]): Promise<string> => {
  const run = await here.up.open(who)
  const sent = await here.up.send(who, run, 1, rows, { last: true, proposes: true })
  if (sent.outcome !== 'written') throw new Error(sent.outcome)
  return run
}
const undo = (operationId: string | null, who = here.main): Promise<unknown> =>
  db.write(here.at, who, undoing(operationId ?? ''))

describe('a yes', () => {
  it('writes what was asked for, in one operation, and only what was chosen', async () => {
    const [id, at] = await asked(
      { seal: 'ok', stamp: 'A' },
      { seal: 'bad', seal_no: 'N2', stamp: 'B' },
    )
    const told = yes(await accept([at['seal'] ?? '', at['stamp'] ?? '']))
    expect(told.written).toHaveLength(2)
    expect(told).toMatchObject({ already: [], skipped: [] })
    const now = await here.dataOf(id)
    expect(now).toMatchObject({ seal: 'bad', stamp: 'B', version: 2 })
    expect(now).not.toHaveProperty('seal_no')
    expect(await here.open()).toEqual(['seal_no: null -> N2'])
    const { rows } = await db.owner.query(
      `select o.kind, o.source_ref, count(v.id)::int as n, bool_and(v.decided_by = $2) as theirs,
              bool_and(v.decided_party_id is null) as nobody
         from operation o join value_proposal v on v.operation_id = o.id where o.id = $1 group by o.id`,
      [told.operationId, here.main.userId],
    )
    expect(rows).toEqual([
      { kind: 'bulk_edit', source_ref: 'proposals:crate', n: 2, theirs: true, nobody: true },
    ])
  })
  it('writes gathered results, item by item, and empties a place', async () => {
    const id = await here.crate({ stamp: 'A' })
    const looks = { left: { outcome: 'red', depth: 3 }, right: { depth: 4.5 } }
    await upload(here.sub, [filed(id, { looks, outcome: 'blue', stamp: null })])
    const at = await waiting(id)
    expect(Object.keys(at)).toHaveLength(5)
    expect(yes(await accept(Object.values(at))).written).toHaveLength(5)
    const now = await here.dataOf(id)
    expect(now).toMatchObject({ looks, outcome: 'blue', version: 2 })
    expect(now).not.toHaveProperty('stamp')
  })
  it('does not write where something else stands by now, and the value may still be refused', async () => {
    const [id, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
    await here.write(here.main, id, { stamp: 'C' })
    expect(codes(await accept([at['stamp'] ?? '']))).toEqual(['value_changed'])
    expect((await here.dataOf(id))['stamp']).toBe('C')
    expect(await here.open()).toHaveLength(1)
    await here.write(here.main, id, { stamp: 'A' }, { version: 2 })
    expect(codes(await accept([at['stamp'] ?? '']))).toEqual([])
  })
  it('the value stands there by now: closed, with no operation', async () => {
    const [id, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
    await here.write(here.main, id, { stamp: 'B' })
    const before = await here.count('operation')
    const told = await accept(Object.values(at))
    expect(told).toMatchObject({ operationId: null, written: [], already: Object.values(at) })
    expect(await here.count('operation')).toBe(before)
    expect(await accept(Object.values(at))).toMatchObject({ already: Object.values(at) })
  })
  it('two for one place: neither is written, and that of the other company stays when one is chosen', async () => {
    const id = await here.crate({ stamp: 'A', words: 'w' })
    await here.write(here.sub, id, { stamp: 'B' })
    const site = await db.person(here.at, ['site'], null)
    await here.write(site, id, { stamp: null })
    const all = (await here.kept()).map((one) => one.id)
    expect(all).toHaveLength(2)
    expect(codes(await accept(all))).toEqual(['same_place', 'same_place'])
    expect((await here.dataOf(id))['stamp']).toBe('A')
    expect(yes(await accept(all.slice(0, 1))).written).toHaveLength(1)
    expect(await here.open()).toHaveLength(1)
    expect(codes(await accept(all.slice(1)))).toEqual(['value_changed'])
  })
  it('a value the field does not take is left out, and the rest of the record is written', async () => {
    const id = await here.crate()
    await upload(here.sub, [filed(id, { looks: { left: { outcome: 'red', depth: 3 } } })])
    const at = await waiting(id)
    await db.owner.query(`alter table value_proposal disable trigger user`)
    await db.owner.query(`update value_proposal set value = '"gone"' where id = $1`, [
      at['left.outcome'],
    ])
    await db.owner.query(`alter table value_proposal enable trigger user`)
    const told = yes(await accept(Object.values(at)))
    expect(told.written).toEqual([at['left.depth']])
    expect(told.skipped).toMatchObject([
      { id: at['left.outcome'], code: 'validation_failed', fields: [{ path: 'looks.outcome' }] },
    ])
    expect((await here.dataOf(id))['looks']).toEqual({ left: { depth: 3 } })
    expect(await here.open()).toEqual(['left.outcome: null -> gone'])
  })
  it('is for who may decide; whoever is not told of it cannot tell it from none', async () => {
    const [id, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
    const ids = Object.values(at)
    for (const who of [here.sub, here.colleague])
      expect(codes(await accept(ids, { who }))).toEqual(['forbidden'])
    const none = [randomUUID()]
    const strip = (told: object, mine: readonly string[]): string =>
      JSON.stringify(told).replaceAll(mine[0] ?? '', 'x')
    for (const ask of [
      (all: string[]) => accept(all, { who: others }),
      (all: string[]) => reject(all, others),
    ])
      expect(strip(await ask(ids), ids)).toBe(strip(await ask(none), none))
    expect(await accept(ids, { who: { ...here.main, userId: here.main.userId } })).toMatchObject({
      written: ids,
    })
    expect((await here.dataOf(id))['stamp']).toBe('B')
  })
})

describe('the same again', () => {
  it('is asked of what waits and not of its record, which may come in two parts', async () => {
    const [id, at] = await asked({ stamp: 'A', seal: 'ok' }, { stamp: 'B', seal: 'bad' })
    const [one, two] = [[at['stamp'] ?? ''], [at['seal'] ?? '']]
    const requestId = randomUUID()
    const first = yes(await accept(one, { requestId }))
    const second = yes(await accept(two, { requestId }))
    expect(second).toMatchObject({ operationId: first.operationId, written: two })
    expect(await here.dataOf(id)).toMatchObject({ stamp: 'B', seal: 'bad', version: 3 })
    const before = await here.count('operation')
    for (const part of [one, two])
      expect(await accept(part, { requestId })).toMatchObject({ written: part, already: [] })
    expect(await here.count('operation')).toBe(before)
    // both parts go back together
    expect(await undo(first.operationId)).toMatchObject({ outcome: 'reverted' })
    expect(await here.dataOf(id)).toMatchObject({ stamp: 'A', seal: 'ok' })
  })
  it('by the same person it was done; by somebody else it is decided', async () => {
    const [, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
    const ids = Object.values(at)
    await accept(ids)
    expect(await accept(ids)).toMatchObject({ written: [], already: ids, skipped: [] })
    const second = await db.person(here.at, ['main'], null)
    expect(codes(await accept(ids, { who: second }))).toEqual(['decided'])
    expect(codes(await reject(ids))).toEqual(['decided'])
  })
  it('an id of a request that did something else', async () => {
    const [id, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
    const requestId = randomUUID()
    await here.write(here.main, id, { words: 'w' }, { requestId })
    expect(await accept(Object.values(at), { requestId })).toEqual({ outcome: 'request_taken' })
  })
})

describe('a no', () => {
  it('closes them with one note, changes no record, and may be said again', async () => {
    const [id, at] = await asked({ stamp: 'A', seal: 'ok' }, { stamp: 'B', seal: 'bad' })
    const ids = Object.values(at)
    const before = await here.count('operation')
    for (const note of ['no report', 'again'])
      expect(await reject(ids, here.main, note)).toMatchObject({ rejected: ids, skipped: [] })
    expect(await here.count('operation')).toBe(before)
    expect((await here.dataOf(id)).version).toBe(1)
    const told = await here.told(here.sub)
    expect(told.map(({ status, note }) => `${status} ${String(note)}`)).toEqual([
      'rejected no report',
      'rejected no report',
    ])
    expect(codes(await accept(ids))).toEqual(['decided', 'decided'])
    expect(codes(await reject(ids, here.sub))).toEqual(['forbidden', 'forbidden'])
  })
})

describe('undone', () => {
  it('the value goes back, nothing waits again, and the list says so', async () => {
    const [id, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
    const { operationId } = yes(await accept(Object.values(at)))
    expect(await only(here.sub, 'own')).toMatchObject({ status: 'accepted', isUndone: false })
    await undo(operationId)
    expect((await here.dataOf(id))['stamp']).toBe('A')
    expect(await here.open()).toEqual([])
    expect(await only(here.sub, 'own')).toMatchObject({ status: 'accepted', isUndone: true })
    expect(codes(await accept(Object.values(at)))).toEqual(['decided'])
  })
  it('a yes that was undone is no work on what an upload wrote before, but the right to replace is asked', async () => {
    const written = async (): Promise<readonly [string, string]> => {
      const id = await here.crate()
      const first = await upload(here.sub, [filed(id, { stamp: 'A' })])
      await here.write(here.sub, id, { stamp: 'B' }, { version: 2 })
      await undo(yes(await accept(Object.values(await waiting(id)))).operationId)
      return [id, first]
    }
    const [id, first] = await written()
    await here.up.undoAll(here.main, first)
    expect(await here.dataOf(id)).not.toHaveProperty('stamp')
    // whoever may not replace it has it only until another operation writes there, one that is undone as well
    const [other, second] = await written()
    await here.up.undoAll(here.sub, second)
    expect((await here.dataOf(other))['stamp']).toBe('A')
  })
  it('a yes that stands stays when the upload that asked for it is undone', async () => {
    const id = await here.crate()
    const run = await upload(here.sub, [filed(id, { outcome: 'blue' })])
    await accept(Object.values(await waiting(id)))
    await here.up.undoAll(here.sub, run)
    expect((await here.dataOf(id))['outcome']).toBe('blue')
  })
})

describe('what the list says', () => {
  const overtaken = async (): Promise<unknown> =>
    (await list(here.main, { side: 'decide', status: 'open' }))?.proposals.map(
      ({ path, isOvertaken }) => `${path} ${String(isOvertaken)}`,
    )
  it('that a value decided together with it was written since; it is accepted still', async () => {
    const [id, at] = await asked({ seal: 'ok', stamp: 'A' }, { seal: 'bad', stamp: 'B' })
    await here.write(here.main, id, { words: 'w' })
    expect(await overtaken()).toEqual(['seal false', 'stamp false'])
    await here.write(here.main, id, { seal_no: 'N9' }, { version: 2 })
    expect(await overtaken()).toEqual(['seal true', 'stamp false'])
    expect(yes(await accept([at['seal'] ?? ''])).written).toHaveLength(1)
  })
  it('a yes to the rest of what the side asked for is no reason, nor that it was undone', async () => {
    const [, at] = await asked({ seal: 'ok' }, { seal: 'bad', seal_no: 'N2' })
    const { operationId } = yes(await accept([at['seal'] ?? '']))
    expect(await overtaken()).toEqual(['seal_no false'])
    await undo(operationId)
    expect(await overtaken()).toEqual(['seal_no false'])
  })
  it('of a gathered result only the same item counts', async () => {
    const id = await here.crate()
    await upload(here.sub, [
      filed(id, { looks: { left: { outcome: 'red' }, right: { outcome: 'red' } } }),
    ])
    await upload(here.main, [filed(id, { looks: { left: { outcome: 'blue' } } })])
    expect(await overtaken()).toEqual(['left.outcome true', 'right.outcome false'])
  })
  it('groups by company and upload, each of which gives its own', async () => {
    const id = await here.crate({ stamp: 'A' })
    const theirs = await here.crate({ stamp: 'A', seal: 'ok' }, here.at.them)
    const run = await upload(here.sub, [filed(id, { stamp: 'B', outcome: 'blue' })])
    await here.write(others, theirs, { stamp: 'B', seal: 'bad' })
    const groups = await reading(here.main, groupProposals)
    expect(groups).toMatchObject([
      {
        ...{ party: { id: here.at.us }, upload: { runId: run }, values: 2, records: 1 },
        paths: ['outcome', 'stamp'],
      },
      {
        party: { id: here.at.them },
        upload: null,
        values: 2,
        records: 1,
        paths: ['seal', 'stamp'],
      },
    ])
    const like = groups[1]?.like ?? ''
    const inGroup = await list(here.main, { side: 'decide', like, path: 'stamp' })
    expect(inGroup?.proposals).toMatchObject([{ recordId: theirs, path: 'stamp' }])
    expect(await list(here.sub, { like })).toBeNull()
    expect(await list(here.sub, { like: randomUUID() })).toBeNull()
    expect(await reading(here.sub, groupProposals)).toEqual([])
  })
})

it('the history says who asked beside who said yes, and nothing of a no', async () => {
  const [id, at] = await asked({ stamp: 'A', seal: 'ok' }, { stamp: 'B', seal: 'bad' })
  await accept([at['stamp'] ?? ''])
  await reject([at['seal'] ?? ''])
  const history = (who: Writer): Promise<RecordHistory | string | null> =>
    reading(who, (tx, writer, grant) => readHistory(tx, writer, grant, id, { limit: 50 }))
  const last = async (who: Writer): Promise<unknown> => {
    const told = await history(who)
    return told !== null && typeof told === 'object' ? told.operations[0] : told
  }
  expect(await last(here.main)).toMatchObject({
    actor: { id: here.main.userId },
    changes: [{ path: 'stamp', old: 'A', new: 'B', askedBy: { id: here.sub.userId } }],
  })
  expect(await last(here.colleague)).toMatchObject({
    actor: { other: true },
    changes: [{ askedBy: { id: here.sub.userId } }],
  })
})

describe('at the same time', () => {
  it('two who say yes: one writes, and the other is told that it is decided', async () => {
    const [id, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
    const second = await db.person(here.at, ['main'], null)
    const ids = Object.values(at)
    const told = await Promise.all([accept(ids), accept(ids, { who: second })])
    expect(told.flatMap((one) => yes(one).written)).toEqual(ids)
    expect(told.flatMap(codes)).toEqual(['decided'])
    expect((await here.dataOf(id)).version).toBe(2)
  })
  it('a yes and whoever takes it back: one of them', async () => {
    for (let turn = 0; turn < 6; turn += 1) {
      const [id, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
      const ids = Object.values(at)
      const [told, back] = await Promise.all([accept(ids), here.withdraw(here.sub, ids)])
      const isWritten = yes(told).written.length === 1
      expect(back).toMatchObject({ withdrawn: isWritten ? [] : ids })
      expect((await here.dataOf(id))['stamp']).toBe(isWritten ? 'B' : 'A')
    }
  })
  it('a yes, a no and the undoing of the upload, many records in any order', async () => {
    for (let turn = 0; turn < 4; turn += 1) {
      const crates = await Promise.all(Array.from({ length: 12 }, () => here.crate()))
      const run = await upload(
        here.sub,
        crates.map((id, line) => filed(id, { outcome: 'blue', words: 'w' }, { line: line + 1 })),
      )
      const ids = (await here.kept()).filter((one) => one.runId === run).map(({ id }) => id)
      const [told, no] = await Promise.all([
        accept(ids),
        reject(ids.toReversed()),
        here.up.undo(here.sub, run, 1),
      ])
      const written = yes(told).written.length
      const refused = 'rejected' in no ? no.rejected.length : 0
      const kept = (await here.kept()).filter((one) => one.runId === run)
      const by = (status: string): number => kept.filter((one) => one.status === status).length
      expect([by('open'), by('accepted'), by('rejected')]).toEqual([0, written, refused])
      const blue = (await here.up.crates()).filter(
        ({ id, data }) => crates.includes(id) && data['outcome'] === 'blue',
      )
      expect(blue).toHaveLength(written)
    }
  })
  it('no yes and no no to what an upload asked for that is being undone, also one that came at the same moment', async () => {
    const id = await here.crate({ stamp: 'A' })
    const run = await upload(here.sub, [filed(id, { stamp: 'B' })])
    const open = Object.values(await waiting(id))
    const groups = (): Promise<readonly unknown[]> => reading(here.main, groupProposals)
    expect(await groups()).toHaveLength(1)
    await db.owner.query('begin')
    await db.owner.query(`update import_run set status = 'undoing' where id = $1`, [run])
    // the step of the undoing is not done yet: the yes waits for it
    const answer = accept(open)
    await new Promise((done) => setTimeout(done, 300))
    await db.owner.query('commit')
    expect(codes(await answer)).toEqual(['not_found'])
    expect(codes(await accept(open))).toEqual(['not_found'])
    expect(codes(await reject(open))).toEqual(['not_found'])
    expect(await groups()).toEqual([])
    expect(await here.dataOf(id)).toMatchObject({ stamp: 'A' })
  })
  it('one that was decided between the reading and the locks is not written', async () => {
    const [id, at] = await asked({ stamp: 'A' }, { stamp: 'B' })
    const ids = Object.values(at)
    let release = (): void => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const ownerWork = reading(here.sub, async (tx, writer, grant) => {
      const { withdrawProposals } = await import('../../src/index.ts')
      const back = await withdrawProposals(tx, writer, grant, { person: here.sub.userId, ids })
      await held
      return back
    })
    const waitingYes = accept(ids)
    setTimeout(release, 150)
    await ownerWork
    expect(codes(await waitingYes)).toEqual(['decided'])
    expect((await here.dataOf(id))['stamp']).toBe('A')
  })
})
