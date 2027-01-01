// Values a rule table gives, written with the record (decision 0030 §2 to §4). Which row counts is in
// tests/records/fills.test.ts, undoing in records-fills-undo.db.test.ts, everything at random in fills-random.db.test.ts.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { RestartScope } from '@qualitek/db/query'
import { readRecords } from '../../src/index.ts'
import type { Wrote } from '../../src/index.ts'
import { change } from '../support.ts'
import { FILLED_DEFINITION, RULE, withRule } from '../records/filled-types.ts'
import { brokenIn, filledProject, openFilledDatabase } from './filled-world.ts'
import type { FilledProject } from './filled-world.ts'
import { recordOf } from './write-checks.ts'
import { changed, erased, opening, refusalsOf, restored, row, writtenOf } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

let db: WriteDatabase
let p: FilledProject
beforeAll(async () => {
  db = await openFilledDatabase()
})
afterAll(() => db.close())
beforeEach(async () => {
  p = await filledProject(db)
})

const OVER_2 = { size_min: 2, rates: { w1: { percent: 10 } } }

describe('a new record', () => {
  it('has its rates and their numbers in the one operation that opens it, written by the engine', async () => {
    await p.norm({ ...OVER_2, flat: 20 })
    const made = row('seam', { seam_no: 'A', size: 4 })
    const operation = await p.did([made])
    expect(await p.state(made.id)).toBe('size 4 | flat 20 N-1 | w1 10 N-1')
    expect(await p.history(operation)).toEqual([
      ...['flat ->20 engine', 'flat_rule ->N-1 engine'],
      ...['looks.share[w1] ->10 engine', 'looks.share_rule[w1] ->N-1 engine'],
      ...['seam_no ->A', 'size ->4'],
    ])
    expect((await recordOf(db.owner, made.id)).version).toBe(1)
    expect(await brokenIn(db, p.at)).toEqual([])
  })

  it('keeps the default where no rule fits, and takes the rule over it where one does', async () => {
    await p.norm({ size_min: 2, flat: 20 })
    expect(await p.state(await p.seam({ size: 1 }))).toBe('size 1 | flat 100 -')
    expect(await p.state(await p.seam({ size: 2 }))).toBe('size 2 | flat 20 N-1')
  })

  it('keeps what the person says, the default itself and nothing at all too', async () => {
    await p.norm({ flat: 20, rates: { w1: { percent: 10 }, w2: { percent: 5 } } })
    const id = await p.seam({ size: 4, flat: 100, looks: { w1: { share: null } } })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w2 5 N-1')
    expect(await p.state(await p.seam({ flat: null }))).toBe('size - | w1 10 N-1 | w2 5 N-1')
  })

  it('writes nothing into an item that is out of use', async () => {
    await p.norm({ rates: { w1: { percent: 10 } } })
    // the row had it before the item went out of use
    await db.owner.query(
      `update record set data = jsonb_set(data, '{rates,w_old}', '{"percent": 30}') where type = 'norm' and project_id = $1`,
      [p.at.projectId],
    )
    const id = await p.seam({ size: 4 })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
  })

  it('is not given anything by a rule in the bin', async () => {
    const norm = await p.norm(OVER_2)
    await p.did([erased('norm', norm, 1)])
    expect(await p.state(await p.seam({ size: 4 }))).toBe('size 4 | flat 100 -')
  })
})

describe('a record that changes', () => {
  it('follows what the rules look up by, in the same operation, and is one version further', async () => {
    await p.norm({ ...OVER_2, flat: 20 })
    const id = await p.seam({ size: 1 })
    const operation = await p.set(id, { size: 4 })
    expect(await p.state(id)).toBe('size 4 | flat 20 N-1 | w1 10 N-1')
    expect(await p.history(operation)).toEqual([
      ...['flat 100>20 engine', 'flat_rule ->N-1 engine'],
      ...['looks.share[w1] ->10 engine', 'looks.share_rule[w1] ->N-1 engine', 'size 1>4'],
    ])
    expect((await recordOf(db.owner, id)).version).toBe(2)

    // no rule fits any more: the default comes back, and a rate without one goes
    const back = await p.set(id, { size: 1 })
    expect(await p.state(id)).toBe('size 1 | flat 100 -')
    expect(await p.history(back)).toEqual([
      ...['flat 20>100 engine', 'flat_rule N-1>- engine'],
      ...['looks.share[w1] 10>- engine', 'looks.share_rule[w1] N-1>- engine', 'size 4>1'],
    ])
    expect(await brokenIn(db, p.at)).toEqual([])
  })

  it('takes the new rule by itself only when it is changed', async () => {
    await p.norm(OVER_2)
    const id = await p.seam({ size: 4 })
    await p.norm({ size_min: 5, rates: { w1: { percent: 30 } } })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
    await p.set(id, { size: 5 })
    expect(await p.state(id)).toBe('size 5 | flat 100 - | w1 30 N-2')
  })

  it('runs on a field that is named among the changes and not looked up by', async () => {
    const id = await p.seam({ size: 4 })
    await p.norm(OVER_2)
    await p.set(id, { words: 'x' })
    expect(await p.state(id)).toBe('size 4 | flat 100 -')
    await p.set(id, { turn: 1 })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
  })

  it('keeps what a person wrote, and only its number goes', async () => {
    await p.norm({ ...OVER_2, flat: 20 })
    const id = await p.seam({ size: 4 })
    const operation = await p.set(id, { flat: 50, looks: { w1: { share: 60 } } })
    expect(await p.history(operation)).toEqual([
      ...['flat 20>50', 'flat_rule N-1>- engine'],
      ...['looks.share[w1] 10>60', 'looks.share_rule[w1] N-1>- engine'],
    ])
    await p.set(id, { size: 5 })
    expect(await p.state(id)).toBe('size 5 | flat 50 - | w1 60 -')
  })

  it('keeps the 100 a person wrote over another value, and not the default nobody wrote', async () => {
    await p.norm({ size_min: 2, flat: 20 })
    const [typed, preset] = [await p.seam({ size: 1 }), await p.seam({ size: 1 })]
    await p.set(typed, { flat: 50 })
    await p.set(typed, { flat: 100 })
    // the same value again is no change, and does not make it theirs
    expect(await p.set(preset, { flat: 100 })).toBe('nothing')
    for (const id of [typed, preset]) await p.set(id, { size: 4 })
    expect(await p.state(typed)).toBe('size 4 | flat 100 -')
    expect(await p.state(preset)).toBe('size 4 | flat 20 N-1')
  })

  it('leaves the number when the same value is written, also beside a change', async () => {
    await p.norm(OVER_2)
    const id = await p.seam({ size: 4 })
    expect(await p.set(id, { looks: { w1: { share: 10 } } })).toBe('nothing')
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
    await p.set(id, { size: 1, looks: { w1: { share: 10 } } })
    expect(await p.state(id)).toBe('size 1 | flat 100 -')
  })

  it('takes what the person says in the same request over the rule', async () => {
    await p.norm(OVER_2)
    const id = await p.seam({ size: 1 })
    await p.set(id, { size: 4, looks: { w1: { share: 70 } } })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 70 -')
  })

  it('fills a rate somebody emptied once a rule fits; without a rule it stays empty', async () => {
    const id = await p.seam({ size: 4 })
    await p.set(id, { flat: null })
    await p.set(id, { size: 5 })
    expect(await p.state(id)).toBe('size 5')
    await p.norm({ size_min: 2, flat: 20 })
    await p.set(id, { size: 4 })
    expect(await p.state(id)).toBe('size 4 | flat 20 N-1')
    await p.set(id, { flat: null, size: 6 })
    expect(await p.state(id)).toBe('size 6')
  })

  it('does not touch an item that is out of use, but takes the number from beside a value a person changes', async () => {
    await p.norm(OVER_2)
    const id = await p.seam({ size: 1 })
    await db.owner.query(
      `update record set data = data || '{"looks": {"w_old": {"share": 40, "share_rule": "N-9"}}}' where id = $1`,
      [id],
    )
    await p.set(id, { size: 4 })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1 | w_old 40 N-9')
    await p.set(id, { looks: { w_old: { share: 41 } } })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1 | w_old 41 -')
  })

  it('does not run when a record comes back from the bin', async () => {
    const id = await p.seam({ size: 4 })
    await p.did([erased('seam', id, 1)])
    await p.norm(OVER_2)
    await p.did([restored('seam', id)])
    expect(await p.state(id)).toBe('size 4 | flat 100 -')
  })

  it('is written, many at once, each by itself; one that is refused keeps nobody back', async () => {
    await p.norm(OVER_2)
    const seam = (): Promise<string> => p.seam({ size: 1 })
    const ids = [await seam(), await seam(), await seam(), await seam()]
    const [a = '', b = '', c = '', d = ''] = ids
    const wrote = await p.send([
      changed('seam', a, 1, { size: 4 }),
      changed('seam', b, 1, { size: 'x' }),
      changed('seam', c, 1, { words: 'y' }),
      changed('seam', d, 1, { size: 5 }),
      row('seam', { seam_no: 'New', size: 9 }),
      row('seam', { seam_no: 'Newer', size: 8 }),
    ])
    expect(refusalsOf(wrote)).toEqual(['validation_failed size:wrong_type'])
    expect(await Promise.all(ids.map(p.state))).toEqual([
      ...['size 4 | flat 100 - | w1 10 N-1', 'size 1 | flat 100 -', 'size 1 | flat 100 -'],
      'size 5 | flat 100 - | w1 10 N-1',
    ])
    const opened = writtenOf(wrote).written.filter((id) => !ids.includes(id))
    expect((await Promise.all(opened.map(p.state))).toSorted()).toEqual([
      ...['size 8 | flat 100 - | w1 10 N-1', 'size 9 | flat 100 - | w1 10 N-1'],
    ])
    expect(await brokenIn(db, p.at)).toEqual([])
  })
})

describe('what is read', () => {
  /** The tables each statement of the write reads. */
  async function statements(
    id: string,
    changes: object,
  ): Promise<{ rules: number; history: number }> {
    const { version } = await recordOf(db.owner, id)
    const seen: string[] = []
    await db.write(p.at, p.boss, (tx, writer) => {
      const watched = tx.withPlugin({
        transformQuery: ({ node }) => {
          seen.push(JSON.stringify(node))
          return node
        },
        transformResult: ({ result }) => Promise.resolve(result),
      })
      return opening([changed('seam', id, version, changes)])(
        watched as unknown as typeof tx,
        writer,
      )
    })
    const having = (text: string): number => seen.filter((one) => one.includes(text)).length
    return {
      rules: having('select r.id, r.type, r.key, r.version, r.data from record r'),
      history: having('concat_ws'),
    }
  }

  it('are the rules only when they may change something, and the history only for a default', async () => {
    const id = await p.seam({ size: 1 })
    expect(await statements(id, { words: 'x' })).toEqual({ rules: 0, history: 0 })
    expect(await statements(id, { flat: 40 })).toEqual({ rules: 0, history: 0 })
    // no rule has anything to say about the default
    expect(await statements(id, { size: 2 })).toEqual({ rules: 1, history: 0 })
    const other = await p.seam({ size: 1 })
    await p.norm({ size_min: 2, flat: 20 })
    expect(await statements(other, { size: 2 })).toEqual({ rules: 1, history: 1 })
    // the number says whose it is
    expect(await statements(other, { size: 3 })).toEqual({ rules: 1, history: 0 })
  })
})

describe('people who see less', () => {
  it('fill in what they do not see, and their answer says nothing of it', async () => {
    await p.norm({ ...OVER_2, flat: 20 })
    const id = await p.seam({ size: 1 })
    for (const [role, paths] of [
      ['hand', ['flat', 'flat_rule', 'looks.share', 'looks.share_rule']],
      ['half_blind', ['flat', 'looks.share']],
      ['blind_hand', []],
    ] as const) {
      const who = await db.person(p.at, [role])
      const before = await recordOf(db.owner, id)
      const told = await db.write(p.at, who, async (tx, writer) => {
        const size = before.data['size'] === 1 ? 4 : 1
        const rows = [changed('seam', id, before.version, { size })]
        const wrote = await opening(rows)(tx, writer)
        const reader = { ...writer }
        const grant = writer.access.record('seam', 'read')
        if (grant === null) throw new Error('no grant')
        const [read] = await readRecords(tx, reader, grant, [id])
        return { wrote, read }
      })
      expect(writtenOf(told.wrote).refused, role).toEqual([])
      const { refused, warnings, notRestored } = writtenOf(told.wrote)
      const said = JSON.stringify([told.read, refused, warnings, notRestored])
      for (const path of ['flat', 'flat_rule', 'share', 'share_rule'])
        expect(said.includes(`"${path}"`), `${role} ${path}`).toBe(
          paths.some((one) => one.split('.').at(-1) === path),
        )
      expect(said.includes('norm'), role).toBe(false)
      const { data } = await recordOf(db.owner, id)
      expect(data['flat'], role).toBe(data['size'] === 1 ? 100 : 20)
    }
  })

  it('cannot write the number, and learn of it only what they see', async () => {
    const id = await p.seam({ size: 1 })
    const refusedFor = async (role: string): Promise<readonly string[]> => {
      const who = await db.person(p.at, [role])
      return refusalsOf(await p.send([changed('seam', id, 1, { flat_rule: 'mine' })], who))
    }
    const readOnly = ['validation_failed flat_rule:field_read_only']
    expect(await refusedFor('opener')).toEqual(readOnly)
    expect(await refusedFor('hand')).toEqual(readOnly)
    expect(await refusedFor('blind_hand')).toEqual(['validation_failed flat_rule:unknown_field'])
    expect(await refusedFor('half_blind')).toEqual(['validation_failed flat_rule:unknown_field'])
  })
})

describe('at the same time, and again', () => {
  it('gives the last state the rates of the last values, when two write one record', async () => {
    await p.norm(OVER_2)
    await p.norm({ grade: 'left', flat: 20 })
    const id = await p.seam({ size: 1 })
    const blocker = await db.another()
    await blocker.query('begin')
    await blocker.query('select 1 from record where id = $1 for update', [id])
    // both wait for the row; whoever comes second has seen an older version
    const both = [{ size: 4 }, { grade: 'left' }].map((changes) =>
      p.send([changed('seam', id, 1, changes)]),
    )
    await blocker.query('commit')
    const refused = (await Promise.all(both)).flatMap(refusalsOf)
    expect(refused).toEqual(['version_conflict'])
    const first = await p.state(id)
    expect(['size 4 | flat 100 - | w1 10 N-1', 'size 1 | flat 20 N-2']).toContain(first)
    await p.set(id, first.startsWith('size 4') ? { grade: 'left' } : { size: 4 })
    expect(await p.state(id)).toBe('size 4 | flat 20 N-2 | w1 10 N-1')
    expect(await brokenIn(db, p.at)).toEqual([])
  })

  it('is not held up by somebody who changes a rule', async () => {
    const norm = await p.norm(OVER_2)
    const blocker = await db.another()
    await blocker.query('begin')
    await blocker.query('update record set version = version where id = $1', [norm])
    const id = await p.seam({ size: 4 })
    await blocker.query('rollback')
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
  })

  it('writes a repeated request once, though the rules are others by then', async () => {
    await p.norm(OVER_2)
    const id = await p.seam({ size: 1 })
    const requestId = randomUUID()
    const again = (): Promise<Wrote> =>
      db.write(p.at, p.boss, opening([changed('seam', id, 1, { size: 4 })], { requestId }))
    const operation = writtenOf(await again()).operationId
    await p.norm({ rates: { w1: { percent: 90 } } })
    expect(await again()).toEqual({
      ...{ outcome: 'replayed', operationId: operation, written: [id], notWritten: [] },
      proposed: [],
    })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
    const { rows } = await db.owner.query('select 1 from record_change where operation_id = $1', [
      operation,
    ])
    expect(rows).toHaveLength(3)
  })

  it('works it out again when the write begins again', async () => {
    await p.norm(OVER_2)
    const id = await p.seam({ size: 1 })
    let tries = 0
    await db.write(p.at, p.boss, async (tx, writer) => {
      tries += 1
      const wrote = await opening([changed('seam', id, 1, { size: 4 })])(tx, writer)
      // as when a row it needs is locked
      if (tries === 1) throw new RestartScope('locked')
      return wrote
    })
    expect(tries).toBe(2)
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
    expect((await recordOf(db.owner, id)).version).toBe(2)
  })
})

describe('with another definition', () => {
  const projectOf = async (
    definition: typeof FILLED_DEFINITION,
  ): Promise<[WriteDatabase, FilledProject]> => {
    const own = await openFilledDatabase(definition)
    return [own, await filledProject(own)]
  }

  it('writes as before when the rule cannot run', async () => {
    // as in the packages before the number of the rule came: no row beside the value
    const plain = RULE.do.map(({ set, to }) => ({ set, to }))
    const [own, q] = await projectOf(withRule({ do: plain }))
    try {
      await q.norm({ ...OVER_2, flat: 20 })
      const id = await q.seam({ size: 4 })
      await q.set(id, { size: 5 })
      expect(await q.state(id)).toBe('size 5 | flat 100 -')
    } finally {
      await own.close()
    }
  })

  it('leaves both when the field does not take the value, and says so to the log only', async () => {
    const tight = change(
      FILLED_DEFINITION,
      {
        ...{ at: ['record_types', 'seam', 'fields', 'flat', 'max'], set: 40 },
      },
      { at: ['record_types', 'seam', 'fields', 'flat', 'default'], remove: true },
    )
    const [own, q] = await projectOf(tight)
    try {
      await q.norm({ size_min: 2, flat: 90, rates: { w1: { percent: 10 } } })
      const wrote = await q.send([row('seam', { seam_no: 'A', size: 4 })])
      const { written, misfits } = writtenOf(wrote)
      expect(await q.state(written[0] ?? '')).toBe('size 4 | w1 10 N-1')
      expect(misfits).toEqual([{ rule: 'seam_rates', path: 'flat' }])
    } finally {
      await own.close()
    }
  })

  it('runs when a link is set that is named among the changes', async () => {
    const [own, q] = await projectOf(withRule({ on: ['update:near'] }))
    try {
      const box = row('box', { box_no: 'B' })
      await q.did([box])
      await q.norm(OVER_2)
      const id = await q.seam({ size: 4 })
      await q.set(id, { size: 5 })
      expect(await q.state(id)).toBe('size 5 | flat 100 -')
      await q.set(id, { near: { id: box.id } })
      expect(await q.state(id)).toBe('size 5 | flat 100 - | w1 10 N-1')
    } finally {
      await own.close()
    }
  })

  it('runs on a new record only when the rule says so', async () => {
    const [own, q] = await projectOf(withRule({ on: RULE.on.slice(1) }))
    try {
      await q.norm(OVER_2)
      const id = await q.seam({ size: 4 })
      expect(await q.state(id)).toBe('size 4 | flat 100 -')
      await q.set(id, { size: 5 })
      expect(await q.state(id)).toBe('size 5 | flat 100 - | w1 10 N-1')
    } finally {
      await own.close()
    }
  })
})
