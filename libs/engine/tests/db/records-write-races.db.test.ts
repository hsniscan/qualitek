// Writing records while somebody else writes (decision 0019 §4, "Yarış"): on real connections. What the others are waited
// for with is seen in the database or counted, never timed.
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { NewRow, RequestRow, Wrote } from '../../src/records/write/index.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  refusalsOf,
  restored,
  row,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
/** Stands in the way. */
let holder: pg.Client
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  db = await openWriteDatabase()
  holder = await db.another()
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['opener'])
})

const GIVE_UP_MS = 15_000
async function until(what: string, is: () => boolean | Promise<boolean>): Promise<void> {
  const end = performance.now() + GIVE_UP_MS
  while (!(await is())) {
    if (performance.now() > end) throw new Error(`never: ${what}`)
    await sleep(3)
  }
}

const query = async <T>(text: string, ...values: unknown[]): Promise<readonly T[]> =>
  (await db.owner.query(text, values)).rows as T[]
const count = async (table: string): Promise<number> =>
  (await query(`select 1 from ${table} where project_id = $1`, at.projectId)).length

/** What everybody who waits for a lock in this database waits for; other tests run on the same server. */
const waiting = async (): Promise<readonly string[]> =>
  (
    await query<{ what: string }>(
      `select wait_event as what from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`,
    )
  ).map(({ what }) => what)

async function there(...rows: readonly NewRow[]): Promise<readonly string[]> {
  expect(refusalsOf(await db.write(at, boss, opening(rows)))).toEqual([])
  return rows.map(({ id }) => id)
}

interface Waiting {
  readonly result: Promise<Wrote>
  readonly restarts: string[]
}
/** A write that is told of each time it has to begin again. */
function writing(rows: readonly RequestRow[], more: { queueAfterMs?: number } = {}): Waiting {
  const restarts: string[] = []
  const wait = { queueAfterMs: 60_000, ...more, onRestart: (r: string) => restarts.push(r) }
  return { restarts, result: db.write(at, boss, opening(rows), wait) }
}

/** Somebody else does this to a record and is not done before `during` is. */
async function whileDoing<T>(
  [text, ...values]: readonly [string, ...unknown[]],
  during: () => Promise<T>,
): Promise<T> {
  await holder.query('begin')
  await holder.query(text, values)
  try {
    return await during()
  } finally {
    await holder.query('commit')
  }
}

describe('the same request more than once', () => {
  it('at the same moment, three times: one operation, and all three are told of it', async () => {
    for (let turn = 0; turn < 10; turn += 1) {
      const requestId = randomUUID()
      // a type without a key: nothing but the request says that it is the same
      const rows = [row('scrap', { words: String(turn) }), row('scrap', { nobody: 1 })]
      const all = await Promise.all(
        [1, 2, 3].map(() => db.write(at, boss, opening(rows, { requestId }))),
      )
      const written = all.filter(({ outcome }) => outcome === 'written').map(writtenOf)
      const [first] = written
      expect(written).toHaveLength(1)
      const replayed = {
        ...{ outcome: 'replayed', operationId: first?.operationId, written: [rows[0]?.id] },
        ...{ notWritten: [rows[1]?.id], proposed: [] },
      }
      expect(all.filter(({ outcome }) => outcome !== 'written')).toEqual([replayed, replayed])
    }
    expect([await count('record'), await count('operation')]).toEqual([10, 10])
  })

  it('while the first one is still written: it waits for the answer and is not refused', async () => {
    const [requestId, rows] = [randomUUID(), [row('box', { box_no: 'B1' })]]
    const restarts: string[] = []
    let isOpen = false
    let letGo = false
    const first = db.write(at, boss, async (tx, writer) => {
      const created = await opening(rows, { requestId })(tx, writer)
      isOpen = true
      while (!letGo) await sleep(2)
      return created
    })
    await until('written, not committed', () => isOpen)
    const second = db.write(at, boss, opening(rows, { requestId }), {
      onRestart: (r) => restarts.push(r),
    })
    await until('second tries', () => restarts.length >= 3)
    letGo = true
    expect((await first).outcome).toBe('written')
    expect((await second).outcome).toBe('replayed')
    expect(new Set(restarts)).toEqual(new Set(['same_request']))
  })

  it('with the id of a request of somebody else it is another one', async () => {
    const requestId = randomUUID()
    const other = await db.person(at, ['opener'])
    const [a, b] = [[row('box', { box_no: 'A' })], [row('box', { box_no: 'B' })]]
    expect((await db.write(at, boss, opening(a, { requestId }))).outcome).toBe('written')
    expect((await db.write(at, other, opening(b, { requestId }))).outcome).toBe('written')
  })
})

describe('the same new keys', () => {
  it('of two at once one gets it, and the other is told that it is taken', async () => {
    for (let turn = 0; turn < 15; turn += 1) {
      const sent = [1, 2].map(() => writing([row('box', { box_no: `B${String(turn)}` })]))
      const all = await Promise.all(sent.map(({ result }) => result))
      expect(all.flatMap(refusalsOf)).toEqual(['key_taken box_no:duplicate'])
    }
    expect(await count('record')).toBe(15)
  })

  it('sixty of them in opposite order, from four: one writes, nobody runs into a deadlock', async () => {
    for (let turn = 0; turn < 6; turn += 1) {
      const names = Array.from({ length: 60 }, (_v, i) => `${String(turn)}-${String(i)}`)
      const sent = [names, [...names].reverse(), names, [...names].reverse()].map((list) =>
        writing(list.map((box_no) => row('box', { box_no }))),
      )
      const all = (await Promise.all(sent.map(({ result }) => result))).map(writtenOf)
      expect(all.map(({ written }) => written.length).sort()).toEqual([0, 0, 0, 60])
      expect(sent.flatMap(({ restarts }) => restarts)).not.toContain('deadlock')
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })
})

describe('automatic numbers', () => {
  it('of many at once: every one once, and none left out', async () => {
    const rows = Array.from({ length: 12 }, (_v, i) => [
      row('ticket', { title: `a${String(i)}` }),
      row('ticket', { title: `b${String(i)}` }),
    ])
    await Promise.all(rows.map((two) => writing(two).result))
    const keys = await query<{ key: string }>(
      'select key from record where project_id = $1 order by key',
      at.projectId,
    )
    expect(keys.map(({ key }) => key)).toEqual(
      Array.from({ length: 24 }, (_v, i) => `TK-${String(i + 1).padStart(3, '0')}`),
    )
  })

  it('a write that comes to nothing spends none', async () => {
    const failing = db.write(at, boss, async (tx, writer) => {
      await opening([row('ticket', { title: 'x' })])(tx, writer)
      throw new Error('changed its mind')
    })
    await expect(failing).rejects.toThrow('changed its mind')
    const [id = ''] = await there(row('ticket', { title: 'y' }))
    expect((await recordOf(db.owner, id)).key).toBe('TK-001')
  })
})

describe('the record a new one points to', () => {
  const inBox = (id: string): NewRow => row('thing', { mark: 'M', box: { id } })
  let box = ''
  beforeEach(async () => {
    ;[box = ''] = await there(row('box', { box_no: 'old' }))
  })

  it('is renamed at the moment: the write waits without a connection and takes the new name', async () => {
    // as the writer does it: the update alone would lock less, for the index of the keys is a partial one
    const lock = 'select 1 from record where id = $1 for update'
    const rename = `update record set key = 'new', data = data || '{"box_no":"new"}' where id = $1`
    const thing = inBox(box)
    const { result, restarts } = await whileDoing([lock, box], async () => {
      await holder.query(rename, [box])
      const sent = writing([thing])
      await until('second tries', () => sent.restarts.length >= 3)
      // in memory: whoever asks, and as often as they ask, finds nobody who waits for a lock
      for (let i = 0; i < 60; i += 1) {
        expect(await waiting()).toEqual([])
        await sleep(3)
      }
      return sent
    })
    expect(writtenOf(await result).written).toEqual([thing.id])
    expect((await recordOf(db.owner, thing.id)).key).toBe('new||M')
    expect(new Set(restarts)).toEqual(new Set(['locked']))
  })

  it('is deleted at the moment: the write finds it gone', async () => {
    const remove = 'update record set deleted_at = now(), deleted_by = $2 where id = $1'
    const { result } = await whileDoing(
      ['select 1 from record where id = $1 for update', box],
      async () => {
        const sent = writing([inBox(box)])
        await until('second tries', () => sent.restarts.length >= 2)
        await holder.query(remove, [box, boss.userId])
        return sent
      },
    )
    expect(refusalsOf(await result)).toEqual(['validation_failed box:link_not_found'])
  })

  it('may be edited meanwhile, and not deleted before the write is over', async () => {
    let letGo = false
    let isOpen = false
    const thing = inBox(box)
    const write = db.write(at, boss, async (tx, writer) => {
      const created = await opening([thing])(tx, writer)
      isOpen = true
      while (!letGo) await sleep(2)
      return created
    })
    await until('written, not committed', () => isOpen)
    const lock = (how: string): Promise<unknown> =>
      holder.query(`select 1 from record where id = $1 for ${how} nowait`, [box])
    try {
      await expect(lock('no key update')).resolves.toBeDefined()
      await expect(lock('update')).rejects.toMatchObject({ code: '55P03' })
    } finally {
      letGo = true
    }
    expect(writtenOf(await write).written).toEqual([thing.id])
  })

  it('nobody waits for a record they do not see, nor keeps it from others', async () => {
    const near = await db.person(at, ['near_opener'])
    const [theirs = ''] = await there(row('box', { box_no: 'T', holder: at.them }))
    const asks = [changed('box', theirs, 1, { box_no: 'X' }), erased('box', theirs, 1)]
    const lock = 'select 1 from record where id = $1 for update nowait'
    const restarts: string[] = []
    const wait = { onRestart: (reason: string) => restarts.push(reason) }
    for (const one of [...asks, restored('box', theirs)]) {
      await holder.query('begin')
      try {
        await holder.query(lock, [theirs])
        expect(refusalsOf(await db.write(at, near, opening([one]), wait))).toEqual(['not_found'])
      } finally {
        await holder.query('rollback')
      }
      // and while the write is not over yet the record is free for everybody else
      const told = await db.write(at, near, async (tx, writer) => {
        const wrote = await opening([one])(tx, writer)
        await holder.query(lock, [theirs])
        return wrote
      })
      expect(refusalsOf(told)).toEqual(['not_found'])
    }
    expect(restarts).toEqual([])
  })

  it('and with a place in the database the write waits for it there', async () => {
    // it takes a place only once it was refused, so somebody has to have the turn first
    const turn = `select pg_advisory_xact_lock(app_project_lock_key($1))`
    const other = await db.another()
    await other.query('begin')
    await other.query('select 1 from record where id = $1 for update', [box])
    const sent = await whileDoing([turn, at.projectId], async () => {
      const one = writing([inBox(box)], { queueAfterMs: 0 })
      await until('in the line', async () => (await waiting()).includes('advisory'))
      return one
    })
    await until('waits for the row', async () =>
      (await waiting()).some((what) => what === 'transactionid' || what === 'tuple'),
    )
    await other.query('commit')
    expect(writtenOf(await sent.result).written).toHaveLength(1)
    expect(sent.restarts).toEqual([])
  })

  it('and gives the place back when it has its rows, not when it is over', async () => {
    const turn = `select pg_advisory_xact_lock(app_project_lock_key($1))`
    const inLine = async (n: number): Promise<void> => {
      const line = async (): Promise<number> =>
        (await waiting()).filter((what) => what === 'advisory').length
      await until(`${String(n)} in the line`, async () => (await line()) === n)
    }
    const wait = { queueAfterMs: 0 }
    let [isOpen, letGo] = [false, false]
    const first = await whileDoing([turn, at.projectId], async () => {
      const work = db.write(
        at,
        boss,
        async (tx, writer) => {
          const created = await opening([inBox(box)])(tx, writer)
          isOpen = true
          while (!letGo) await sleep(2)
          return created
        },
        wait,
      )
      await inLine(1)
      // or else nobody knows which of the two promises is waited for
      return { work }
    })
    try {
      await until('written, not committed', () => isOpen)
      await holder.query('begin')
      const change = holder.query(turn, [at.projectId])
      await inLine(1)
      const second = db.write(at, boss, opening([row('box', { box_no: 'next' })]), wait)
      // behind the change, in the one place there is for the project
      await inLine(2)
      letGo = true
      await change
      await holder.query('commit')
      expect(writtenOf(await second).written).toHaveLength(1)
    } finally {
      letGo = true
    }
    expect(writtenOf(await first.work).written).toHaveLength(1)
  })

  it('eight point to the same ones, half of them in opposite order, and nobody waits', async () => {
    const boxes = await there(
      ...Array.from({ length: 20 }, (_v, i) => row('box', { box_no: `B${String(i)}` })),
    )
    const all = await Promise.all(
      Array.from({ length: 8 }, (_v, n) => {
        const order = n % 2 === 0 ? boxes : [...boxes].reverse()
        return writing(
          order.map((id, i) => row('part', { part_no: `P${String(n)}-${String(i)}`, box: { id } })),
        )
      }).map(async ({ result, restarts }) => [writtenOf(await result).written.length, restarts]),
    )
    expect(all).toEqual(Array.from({ length: 8 }, () => [20, []]))
  })
})

/** All of these at once, each by itself; what each came to, and why any of them began again. */
async function atOnce(...requests: readonly (readonly RequestRow[])[]): Promise<{
  readonly told: readonly (readonly string[])[]
  readonly restarts: readonly string[]
}> {
  const sent = requests.map((rows) => writing(rows))
  const told = await Promise.all(sent.map(async ({ result }) => refusalsOf(await result)))
  return { told, restarts: sent.flatMap(({ restarts }) => restarts) }
}

/** A company the box is not of. One that writes what is there already changes nothing: it is told nothing, and has not won. */
async function otherHolder(id: string): Promise<string> {
  const { rows } = await db.owner.query<{ holder: string | null }>(
    'select party_id as holder from record where id = $1',
    [id],
  )
  return rows[0]?.holder === at.us ? at.them : at.us
}

describe('the same records', () => {
  it('changed by two from the same version: one of them is told, whatever each has named', async () => {
    const [box = ''] = await there(row('box', { box_no: '0' }))
    for (let version = 1; version <= 15; version += 1) {
      const { told } = await atOnce(
        [changed('box', box, version, { box_no: `a${String(version)}` })],
        [changed('box', box, version, { holder: await otherHolder(box) })],
      )
      expect(told.flat()).toEqual(['version_conflict'])
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('in opposite order, from four, some of them renamed: nobody runs into a deadlock', async () => {
    const ids = await there(
      ...Array.from({ length: 60 }, (_v, i) => row('box', { box_no: `B${String(i)}` })),
    )
    for (let turn = 0; turn < 8; turn += 1) {
      const holder = await otherHolder(ids[0] ?? '')
      const some = (n: number): readonly RequestRow[] =>
        ids.map((id, i) =>
          changed('box', id, turn + 1, {
            holder,
            ...(n % 2 === 0 ? { box_no: `B${String(i)}-${String(turn)}` } : {}),
          }),
        )
      const { told, restarts } = await atOnce(
        ...[some(0), some(1).toReversed(), some(2).toReversed(), some(3)],
      )
      expect(told.map(({ length }) => length).toSorted()).toEqual([0, 60, 60, 60])
      expect(restarts).not.toContain('deadlock')
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('deleted by one and changed by another, brought back by two: each time one of them', async () => {
    const [box = ''] = await there(row('box', { box_no: '1' }))
    for (let turn = 0, version = 1; turn < 10; turn += 1) {
      const both = await atOnce(
        [erased('box', box, version)],
        [changed('box', box, version, { box_no: `n${String(turn)}` })],
      )
      const [erase = [], change = []] = both.told
      expect([erase.length + change.length, turn]).toEqual([1, turn])
      version += 1
      if (erase.length > 0) await db.write(at, boss, opening([erased('box', box, version++)]))
      const back = await atOnce([restored('box', box)], [restored('box', box)])
      expect(back.told.flat()).toEqual(['not_deleted'])
      version += 1
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })
})

describe('the same new numbers', () => {
  it('for sixty records that are there, in opposite order, from four: one gets them', async () => {
    const names = Array.from({ length: 60 }, (_v, i) => String(i))
    const groups = await Promise.all(
      ['a', 'b', 'c', 'd'].map((tag) =>
        there(...names.map((n) => row('box', { box_no: tag + n }))),
      ),
    )
    for (let turn = 0; turn < 10; turn += 1) {
      const versions = await query<{ id: string; version: number }>(
        'select id, version from record where project_id = $1',
        at.projectId,
      )
      const versionOf = new Map(versions.map(({ id, version }) => [id, version]))
      const { told, restarts } = await atOnce(
        ...groups.map((ids, g) => {
          const rows = ids.map((id, i) =>
            changed('box', id, versionOf.get(id) ?? 0, { box_no: `${String(turn)}-${String(i)}` }),
          )
          return g % 2 === 0 ? rows : rows.toReversed()
        }),
      )
      expect(told.map(({ length }) => length).toSorted()).toEqual([0, 60, 60, 60])
      expect(new Set(told.flat())).toEqual(new Set(['key_taken box_no:duplicate']))
      expect(restarts).not.toContain('deadlock')
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })
})

describe('what hangs on a record', () => {
  it('that is deleted while something is put on it: never both', async () => {
    const met = new Set<string>()
    for (let turn = 0; turn < 15; turn += 1) {
      const [box = ''] = await there(row('box', { box_no: `B${String(turn)}` }))
      const thing = row('thing', { mark: `M${String(turn)}`, box: { id: box } })
      const { told } = await atOnce([erased('box', box, 1)], [thing])
      expect(told.flat()).toHaveLength(1)
      met.add(told.flat()[0] ?? '')
    }
    expect(
      [...met].every((one) =>
        /^(?:record_linked|validation_failed box:link_not_found)$/u.test(one),
      ),
    ).toBe(true)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('that is renamed while something is put on it has the new name, every time', async () => {
    const [box = ''] = await there(row('box', { box_no: 'B0' }))
    const [loose = ''] = await there(row('part', { part_no: 'loose' }))
    for (let turn = 1; turn <= 12; turn += 1) {
      const part = row('part', { part_no: `P${String(turn)}`, box: { id: box } })
      const thing = row('thing', { mark: `M${String(turn)}`, part: { id: part.id } })
      const { told, restarts } = await atOnce(
        [changed('box', box, turn, { box_no: `B${String(turn)}` })],
        [part, thing],
        [changed('part', loose, turn, { box: turn % 2 === 0 ? null : { id: box } })],
      )
      expect(told.flat()).toEqual([])
      expect(restarts).not.toContain('deadlock')
      expect(await brokenRules(db.owner, at)).toEqual([])
    }
  })

  it('and came after the look at it: the write begins again and takes it along', async () => {
    const [box = ''] = await there(row('box', { box_no: 'old' }))
    const other = await db.another()
    // as somebody who opens a record on the box: others may do so too, and the box is not renamed meanwhile
    await other.query('begin')
    await other.query('select 1 from record where id = $1 for key share', [box])
    const turn = `select pg_advisory_xact_lock(app_project_lock_key($1))`
    const { sent } = await whileDoing([turn, at.projectId], async () => {
      const one = writing([changed('box', box, 1, { box_no: 'new' })], { queueAfterMs: 0 })
      await until('in the line', async () => (await waiting()).includes('advisory'))
      return { sent: one }
    })
    await until('waits for the row', async () =>
      (await waiting()).some((what) => what === 'transactionid' || what === 'tuple'),
    )
    const [part = ''] = await there(row('part', { part_no: 'P', box: { id: box } }))
    await other.query('commit')
    expect(refusalsOf(await sent.result)).toEqual([])
    expect(sent.restarts).toEqual(['grown'])
    expect((await recordOf(db.owner, part)).key).toBe('new|P')
  })

  it.each([
    // the number of the thing goes through the part, that of the ticket through nothing of the kind
    ['part', 'part_no', 'thing', 'mark', 'part', 'box'],
    ['thing', 'mark', 'ticket', 'title', 'about', 'shelf'],
  ])(
    'a %s that moves, and a %3$s that is put on the old box: they never end up on two',
    async (...names) => {
      const [ground, name, user, title, on, beside] = names
      const [one = '', two = ''] = await there(
        row('box', { box_no: '1' }),
        row('box', { box_no: '2' }),
      )
      const met = new Set<number>()
      for (let turn = 0; turn < 15; turn += 1) {
        const [moved = ''] = await there(
          row(ground, { [name]: `P${String(turn)}`, box: { id: one } }),
        )
        const [other = ''] = await there(
          row(user, { [title]: `M${String(turn)}`, [on]: { id: moved } }),
        )
        const { told } = await atOnce(
          [changed(ground, moved, 1, { box: { id: two } })],
          [changed(user, other, 1, { [beside]: { id: one } })],
        )
        met.add(told.flat().length)
      }
      // whoever comes second is refused
      expect([...met]).toEqual([1])
      const apart = await query(
        `select 1 from record_link b join record_link p on p.from_id = b.from_id and p.field = $2
                                 join record_link g on g.from_id = p.to_id and g.field = 'box'
        where b.project_id = $1 and b.field = $3 and b.to_id <> g.to_id
          and b.deleted_at is null and p.deleted_at is null and g.deleted_at is null`,
        ...[at.projectId, on, beside],
      )
      expect(apart).toEqual([])
      expect(await brokenRules(db.owner, at)).toEqual([])
    },
  )
})

describe('many people without a pause', () => {
  it('open records of every kind, and in the end every rule holds', async () => {
    const people = [
      boss,
      await db.person(at, ['opener'], at.them),
      await db.person(at, ['near_opener']),
      await db.person(at, ['near_opener'], at.them),
    ]
    const boxes = await there(
      ...Array.from({ length: 6 }, (_v, i) =>
        row('box', { box_no: `B${String(i)}`, holder: i % 2 === 0 ? at.us : at.them }),
      ),
    )
    const pick = <T>(all: readonly T[]): T => all[Math.floor(Math.random() * all.length)] as T
    const some = (): NewRow[] => {
      const box = pick(boxes)
      const part = row('part', { box: { id: box }, part_no: `P${String(pick([1, 2, 3, 4, 5]))}` })
      const mark = `M${String(Math.floor(Math.random() * 30))}`
      const thing = row('thing', { mark, box: { id: box }, part: { id: part.id } })
      return [thing, part, row('thing', { mark, box: { id: box } })]
    }
    const work = people
      .flatMap((who) => [who, who])
      .map(async (who) => {
        const outcomes: string[] = []
        for (let i = 0; i < 12; i += 1) {
          const rows = some()
          const requestId = randomUUID()
          const sent = [rows, rows].map((r) => db.write(at, who, opening(r, { requestId })))
          outcomes.push(...(await Promise.all(sent)).map(({ outcome }) => outcome))
        }
        return outcomes
      })
    const outcomes = (await Promise.all(work)).flat()
    expect(outcomes).toHaveLength(192)
    expect(await count('record')).toBeGreaterThan(30)
    expect(await brokenRules(db.owner, at)).toEqual([])
    const counted = await query<{ n: number }>(
      `select count(*)::int as n from operation o
        where project_id = $1
          and record_count <> (select count(distinct record_id) from record_change c where c.operation_id = o.id)`,
      at.projectId,
    )
    expect(counted).toEqual([{ n: 0 }])
  })

  it('change, delete and bring back the same few records, and in the end every rule holds', async () => {
    const people = [
      boss,
      await db.person(at, ['opener'], at.them),
      await db.person(at, ['near_opener']),
      await db.person(at, ['near_opener'], at.them),
    ]
    const boxes = await there(
      ...Array.from({ length: 5 }, (_v, i) =>
        row('box', { box_no: `B${String(i)}`, holder: i % 2 === 0 ? at.us : at.them }),
      ),
    )
    const parts = await there(
      ...Array.from({ length: 8 }, (_v, i) =>
        row('part', { part_no: `P${String(i)}`, box: { id: boxes[i % 5] } }),
      ),
    )
    await there(
      ...Array.from({ length: 20 }, (_v, i) =>
        row('thing', {
          ...{ mark: `M${String(i)}`, part: { id: parts[i % 8] } },
          maker: i % 2 === 0 ? at.us : at.them,
        }),
      ),
    )
    const pick = <T>(all: readonly T[]): T => all[Math.floor(Math.random() * all.length)] as T
    const some = async (): Promise<readonly RequestRow[]> => {
      const now = await query<{ id: string; type: string; version: number; gone: boolean }>(
        `select id, type, version, deleted_at is not null as gone from record where project_id = $1`,
        at.projectId,
      )
      const chosen = new Map(Array.from({ length: 4 }, () => pick(now)).map((r) => [r.id, r]))
      return [...chosen.values()].map(({ id, type, version, gone }): RequestRow => {
        if (gone) return restored(type, id)
        if (Math.random() < 0.2) return erased(type, id, version)
        const n = String(Math.floor(Math.random() * 40))
        if (type === 'box') return changed(type, id, version, { box_no: `B${n}` })
        if (type === 'part')
          return changed(type, id, version, { box: { id: pick(boxes) }, part_no: `P${n}` })
        return changed(type, id, version, {
          ...{ mark: `M${n}`, weight: Number(n), part: { id: pick(parts) } },
          ...(Math.random() < 0.3 ? { box: { id: pick(boxes) } } : { box: null }),
        })
      })
    }
    const restarts: string[] = []
    const work = people
      .flatMap((who) => [who, who])
      .map(async (who) => {
        let written = 0
        for (let i = 0; i < 25; i += 1) {
          const wait = { onRestart: (r: string) => restarts.push(r) }
          const wrote = writtenOf(await db.write(at, who, opening(await some()), wait))
          written += wrote.written.length
        }
        return written
      })
    const written = (await Promise.all(work)).reduce((a, b) => a + b, 0)
    expect(written).toBeGreaterThan(100)
    expect(restarts).not.toContain('deadlock')
    expect(await brokenRules(db.owner, at)).toEqual([])
  })
})
