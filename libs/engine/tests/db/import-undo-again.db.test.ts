// Undoing an upload after another one that wrote on the same records was undone as a whole (decision 0034 §2, item 4, of
// 1 January 2027): what that one wrote and what took it back is nobody's work. Whatever was done by hand still is.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { checkUndoRun, openRun, undoOperation, undoRun, writeChunk } from '../../src/index.ts'
import type { ImportRow, PartUndone } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { FILLED_DEFINITION } from '../records/filled-types.ts'
import { change, role } from '../support.ts'
import { filledProject } from './filled-world.ts'
import {
  brokenAfter,
  fresh,
  IMPORT_DEFINITION,
  next,
  openImportDatabase,
  uploadsOf,
} from './import-world.ts'
import type { Uploads } from './import-world.ts'
import { opening, openWriteDatabase, restored } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const every = ['read', 'create', 'update', 'delete', 'import']
const all = { records: { crate: every, box: every } }

/** Skipped as 'code path,path', or nothing. */
const stayedIn = (undone: readonly PartUndone[]): readonly string[] =>
  undone.flatMap((one) =>
    one.outcome === 'undone'
      ? one.response.skipped.map(({ code, fields }) =>
          [code, fields.map(({ path }) => path).join(',')].join(' ').trim(),
        )
      : [one.outcome],
  )

describe('an upload', () => {
  let db: WriteDatabase
  let at: WriteProject
  let boss: Writer
  let up: Uploads
  beforeAll(async () => {
    db = await openImportDatabase()
  })
  afterAll(() => db.close())
  beforeEach(async () => {
    at = await db.project()
    boss = await db.person(at, ['loader'])
    up = uploadsOf(db, at)
  })

  const upload = async (rows: readonly ImportRow[], who = boss): Promise<string> => {
    const run = await up.open(who)
    const sent = await up.send(who, run, 1, rows, { last: true })
    if (sent.outcome !== 'written' || sent.response.written.length !== rows.length)
      throw new Error(JSON.stringify(sent))
    return run
  }
  const live = async (): Promise<readonly JsonObject[]> =>
    (await up.crates()).filter(({ deleted }) => !deleted).map(({ data }) => data)
  const versionOf = async (id: string): Promise<number> =>
    (await up.crates()).find((one) => one.id === id)?.version ?? 0
  const changing = async (id: string, changes: object): Promise<ImportRow> =>
    next(id, await versionOf(id), changes)
  const counted = async (run: string, who = boss): Promise<number | string> => {
    const checked = await up.check(who, run)
    if (checked.outcome !== 'checked') return checked.outcome
    return checked.response.ok ? checked.response.changedSince : 'no'
  }
  /** What the check says stays is what stays. */
  const undone = async (run: string, stays: readonly string[] = []): Promise<void> => {
    expect(await counted(run)).toBe(stays.length)
    expect(stayedIn(await up.undoAll(boss, run))).toEqual(stays)
  }
  afterEach(async () => {
    expect(await brokenAfter(db, at)).toEqual([])
  })

  it('takes back what it opened once the one that changed it is undone', async () => {
    const [line, weld] = [fresh(1, {}), fresh(2, { packed: '2026-05-01' })]
    const first = await upload([line, weld])
    const second = await upload([
      { ...next(weld.id, 1, { packed: '2026-05-09', words: 'w', inside: { id: line.id } }) },
    ])
    await undone(second)
    expect(await live()).toHaveLength(2)
    await undone(first)
    expect(await live()).toEqual([])
  })

  it('takes back a value it wrote over another one', async () => {
    const old = fresh(1, { words: '0', note: 'n' })
    await upload([old])
    const before = await live()
    const first = await upload([await changing(old.id, { words: '1' })])
    const second = await upload([await changing(old.id, { words: '2', size: 4 })])
    await undone(second)
    await undone(first)
    expect(await live()).toEqual(before)
  })

  it('takes back a link that another one put elsewhere, and a text a value took the place of', async () => {
    const [a, b, c] = [fresh(1, {}), fresh(2, {}), fresh(3, {})]
    await upload([a, b, c])
    const before = await live()
    const first = await upload([
      { ...(await changing(c.id, { inside: { id: a.id } })), texts: { packed: 'K-014' } },
      { ...fresh(4, { inside: { id: a.id } }), texts: { size: 'K-9' } },
    ])
    const opened = (await up.crates()).find(({ key }) => key === 'C-4')?.id ?? ''
    const second = await upload([
      await changing(c.id, { inside: { id: b.id }, packed: '2026-05-02' }),
      await changing(opened, { inside: { id: b.id }, size: 3 }),
    ])
    await undone(second)
    expect((await live())[2]).toMatchObject({ $text: { packed: 'K-014' } })
    await undone(first)
    expect(await live()).toEqual(before)
  })

  it.each(['before', 'between', 'after'])(
    'leaves what was done by hand %s the other one, also when it was put back',
    async (when) => {
      const old = fresh(1, { words: '0' })
      await upload([old])
      const weld = fresh(2, {})
      const first = await upload([weld, await changing(old.id, { words: '1' })])
      const byHand = async (): Promise<void> => {
        for (const note of ['x', null]) await up.edit(boss, weld.id, { note })
        const words = (await up.crates()).find(({ id }) => id === old.id)?.data['words']
        for (const one of ['x', words]) await up.edit(boss, old.id, { words: one })
      }
      if (when === 'before') await byHand()
      const second = await upload([
        await changing(weld.id, { size: 2 }),
        await changing(old.id, { words: '2' }),
      ])
      if (when === 'between') await byHand()
      await up.undoAll(boss, second)
      if (when === 'after') await byHand()
      await undone(first, ['changed', 'changed words'])
      expect(await live()).toHaveLength(2)
    },
  )

  it('leaves a link empty that somebody has emptied, whatever stood there before', async () => {
    const [a, b, c] = [fresh(1, {}), fresh(2, {}), fresh(3, {})]
    const weld = fresh(4, { inside: { id: a.id } })
    await upload([a, b, c, weld])
    const linked = async (): Promise<number> => {
      const { rows } = await db.owner.query(
        'select 1 from record_link where from_id = $1 and deleted_at is null',
        [weld.id],
      )
      return rows.length
    }
    const first = await upload([await changing(weld.id, { inside: { id: b.id } })])
    const second = await upload([await changing(weld.id, { inside: { id: c.id } })])
    await up.edit(boss, weld.id, { inside: null })
    await undone(second, ['changed inside'])
    expect(await linked()).toBe(0)
    await undone(first, ['changed inside'])
    expect(await linked()).toBe(0)
  })

  it('leaves a record the other one could not take its own value back from', async () => {
    const [weld, old] = [fresh(1, { words: '1' }), fresh(2, {})]
    await upload([old])
    const first = await upload([weld, await changing(old.id, { words: '1' })])
    const second = await upload([
      await changing(weld.id, { words: '2' }),
      await changing(old.id, { words: '2' }),
    ])
    const third = await upload([
      await changing(weld.id, { words: '3' }),
      await changing(old.id, { words: '3' }),
    ])
    // the value of the third one stands: nothing of the second goes back
    await undone(second, ['changed words', 'changed words'])
    await undone(third)
    expect((await live()).map(({ words }) => words)).toEqual(['2', '2'])
    await undone(first, ['changed', 'changed words'])
    expect((await live()).map(({ words }) => words)).toEqual(['2', '2'])
  })

  it('leaves it as long as the other one is undone only in part', async () => {
    const [a, b] = [fresh(1, {}), fresh(2, {})]
    const first = await upload([a, b])
    const second = await up.open(boss)
    await up.send(boss, second, 1, [next(a.id, 1, { words: '2' })])
    await up.send(boss, second, 2, [next(b.id, 1, { words: '2' })], { last: true })
    await up.undo(boss, second, 2)
    expect(await counted(first)).toBe(2)
    await up.undo(boss, second, 1)
    await undone(first)
    expect(await live()).toEqual([])
  })

  it('goes although records of the other one pointed to it, unless one of them is there', async () => {
    const [line, side] = [fresh(1, {}), fresh(2, {})]
    const first = await upload([line, side])
    const [weld, other] = [
      fresh(3, { inside: { id: line.id } }),
      fresh(4, { inside: { id: side.id } }),
    ]
    const second = await upload([weld, other])
    await up.edit(boss, other.id, { note: 'by hand' })
    await undone(second, ['changed'])
    // that it is pointed to is no change of it, so it is not counted
    expect(await counted(first)).toBe(0)
    expect(stayedIn(await up.undoAll(boss, first))).toEqual(['linked'])
    expect((await live()).map((data) => data['crate_no'])).toEqual(['C-2', 'C-4'])
  })

  it('stays when a record of the other one was taken out of the bin again', async () => {
    const line = fresh(1, {})
    const first = await upload([line])
    const weld = fresh(2, { inside: { id: line.id } })
    await undone(await upload([weld]))
    await db.write(at, boss, opening([restored('crate', weld.id)]))
    expect(stayedIn(await up.undoAll(boss, first))).toEqual(['linked'])
  })

  it('goes after two others, undone from the last to the first', async () => {
    const weld = fresh(1, { words: '1' })
    const first = await upload([weld])
    const second = await upload([await changing(weld.id, { words: '2' })])
    const third = await upload([await changing(weld.id, { words: '3', note: 'n' })])
    await undone(third)
    await undone(second)
    await undone(first)
    expect(await live()).toEqual([])
  })

  it('closes the company it opened with the record', async () => {
    await db.owner.query(
      `insert into account_member (account_id, user_id, account_role, created_by) values ($1, $2, 'owner', $2)`,
      [at.accountId, boss.userId],
    )
    const run = await up.open(boss)
    const { rows } = await db.owner.query<{ party_id: string }>(
      'select * from app_import_party_open($1, $2, $3, $4, $5, $6)',
      [boss.token, at.projectId, run, randomUUID(), 'New', 'subcontractor'],
    )
    const party = rows[0]?.party_id ?? ''
    const weld = fresh(1, { owner: party })
    await up.send(boss, run, 1, [weld], { last: true })
    await undone(await upload([await changing(weld.id, { owner: at.us })]))
    await undone(run)
    expect(await live()).toEqual([])
    const closed = await db.owner.query(
      'select 1 from party where id = $1 and closed_at is not null',
      [party],
    )
    expect(closed.rows).toHaveLength(1)
  })

  it('undone before the other one stays, and the other one takes back only its own', async () => {
    const weld = fresh(1, { words: '1' })
    const first = await upload([weld])
    const second = await upload([await changing(weld.id, { words: '2' })])
    await undone(first, ['changed'])
    await undone(second)
    expect(await live()).toEqual([{ crate_no: 'C-1', words: '1' }])
  })

  it('leaves what an undoing by hand has put back', async () => {
    const weld = fresh(1, {})
    const first = await upload([weld])
    const edit = await up.edit(boss, weld.id, { note: 'x' })
    const operationId = edit.outcome === 'written' ? (edit.operationId ?? '') : ''
    await db.write(at, boss, (tx, writer) =>
      undoOperation(tx, writer, {
        ...{ operationId, requestId: randomUUID(), person: boss.userId, people: null },
      }),
    )
    await undone(await upload([await changing(weld.id, { words: '2' })]))
    await undone(first, ['changed'])
  })

  it('of who may not delete goes after their own other one, and not after that of somebody else', async () => {
    const filler = await db.person(at, ['filler'])
    const [mine, touched] = [fresh(1, {}), fresh(2, {})]
    const [own, other] = [await upload([mine], filler), await upload([touched], filler)]
    const second = await upload([await changing(mine.id, { words: '2' })], filler)
    await up.undoAll(filler, second)
    expect(await counted(own, filler)).toBe(0)
    expect(stayedIn(await up.undoAll(filler, own))).toEqual([])
    await undone(await upload([await changing(touched.id, { words: '2' })]))
    expect(await counted(other, filler)).toBe('no')
    expect(stayedIn(await up.undoAll(filler, other))).toEqual(['forbidden'])
    // who may delete does it
    await undone(other)
    expect(await live()).toEqual([])
  })
})

describe('a slot of a link', () => {
  it('stays empty once somebody has emptied it, and the one beside it goes back', async () => {
    const slots = { to: 'crate', many: true, slots: true, max: 2 }
    const db = await openWriteDatabase(
      change(IMPORT_DEFINITION, {
        ...{ at: ['record_types', 'crate', 'fields', 'pair'], set: f('link', slots) },
      }),
    )
    try {
      const at = await db.project()
      const boss = await db.person(at, ['loader'])
      const up = uploadsOf(db, at)
      const send = async (rows: readonly ImportRow[]): Promise<string> => {
        const run = await up.open(boss)
        const sent = await up.send(boss, run, 1, rows, { last: true })
        expect(sent).toMatchObject({ response: { refused: [] } })
        return run
      }
      const [a, b] = [fresh(1, {}), fresh(2, {})]
      const pair = (x: { id: string } | null, y: { id: string }): JsonObject => ({
        pair: { set: [x, y].map((one, slot) => ({ slot, id: one?.id ?? null })) },
      })
      const weld = fresh(3, pair(a, a))
      await send([a, b, weld])
      const run = await send([next(weld.id, 1, pair(b, b))])
      expect(await up.edit(boss, weld.id, pair(null, b))).toMatchObject({ outcome: 'written' })
      expect(stayedIn(await up.undoAll(boss, run))).toEqual(['changed pair'])
      const { rows } = await db.owner.query(
        `select position, to_id as "to" from record_link where from_id = $1 and deleted_at is null`,
        [weld.id],
      )
      expect(rows).toEqual([{ position: 1, to: a.id }])
    } finally {
      await db.close()
    }
  })
})

describe('a value only some may replace', () => {
  it('that somebody else wrote over and took back stays for who may not', async () => {
    const definition = change(
      IMPORT_DEFINITION,
      { at: ['record_types', 'crate', 'fields', 'note', 'replace_by'], set: ['main'] },
      { at: ['roles', 'main'], set: role(all) },
    )
    const db = await openWriteDatabase(definition)
    try {
      const at = await db.project()
      const [main, boss] = [await db.person(at, ['main']), await db.person(at, ['loader'])]
      const up = uploadsOf(db, at)
      const old = fresh(1, {})
      const send = async (who: Writer, rows: readonly ImportRow[]): Promise<string> => {
        const run = await up.open(who)
        await up.send(who, run, 1, rows, { last: true })
        return run
      }
      await send(main, [old])
      const first = await send(boss, [next(old.id, 1, { note: '1', words: '1' })])
      const second = await send(main, [next(old.id, 2, { note: '2', words: '2' })])
      expect(stayedIn(await up.undoAll(main, second))).toEqual([])
      expect(await up.check(boss, first)).toMatchObject({ response: { ok: true, changedSince: 1 } })
      expect(stayedIn(await up.undoAll(boss, first))).toEqual(['changed note'])
      expect((await up.crates())[0]?.data).toEqual({ crate_no: 'C-1', note: '1' })
    } finally {
      await db.close()
    }
  })
})

describe('what a rule gave', () => {
  it('goes back with both, and by hand it holds the record', async () => {
    const definition = change(
      FILLED_DEFINITION,
      { at: ['roles', 'opener', 'records', 'seam'], set: every },
      {
        at: ['imports'],
        set: {
          seams: {
            ...{ label: { tr: 'x', en: 'x' }, record_type: 'seam', mode: 'upsert' },
            ...{ match: ['seam_no'], columns: [] },
          },
        },
      },
    )
    const db = await openWriteDatabase(definition)
    try {
      const p = await filledProject(db)
      const { at, boss } = p
      await p.norm({ size_min: 2, rates: { w1: { percent: 10 } } })
      const norm = await p.norm({ size_min: 5, rates: { w1: { percent: 20 } } })
      const upload = async (rows: readonly ImportRow[]): Promise<string> => {
        const id = randomUUID()
        await db.write(at, boss, (tx, writer) =>
          openRun(tx, writer, id, {
            ...{ person: boss.userId, type: 'seam', importId: 'seams', mappingId: null },
            ...{ fileName: 'list.xlsx', fileHash: 'a'.repeat(64), fileRows: 9 },
          }),
        )
        const sent = await db.write(at, boss, (tx, writer) =>
          writeChunk(tx, writer, {
            ...{ runId: id, part: 1, rows, last: true, digest: '1' },
            ...{ person: boss.userId, planned: rows.length },
          }),
        )
        expect(sent).toMatchObject({ response: { refused: [] } })
        return id
      }
      const undo = async (id: string): Promise<readonly string[]> => {
        const checked = await db.write(at, boss, (tx, writer) =>
          checkUndoRun(tx, writer, { id, person: boss.userId, before: null }),
        )
        const undone = await db.write(at, boss, (tx, writer) =>
          undoRun(tx, writer, { id, person: boss.userId, part: 1 }),
        )
        const stays = stayedIn([undone])
        expect(checked).toMatchObject({ response: { ok: true, changedSince: stays.length } })
        return stays
      }
      const seam = (id: string, size: number, version: number): ImportRow =>
        version === 0
          ? {
              ...{ op: 'create', id, type: 'seam', row: 1 },
              values: { seam_no: `U-${id}`, size },
            }
          : { op: 'update', id, type: 'seam', row: 1, version, changes: { size } }
      const old = await p.seam({ size: 1 })
      const [weld, held] = [randomUUID(), randomUUID()]
      const first = await upload([seam(weld, 3, 0), seam(held, 3, 0), seam(old, 3, 1)])
      expect(await p.state(old)).toContain('w1 10 N-1')
      const second = await upload([seam(weld, 6, 1), seam(held, 6, 1), seam(old, 6, 2)])
      expect(await p.state(old)).toContain('w1 20 N-2')
      // the rule itself is not one of them
      await p.set(norm, { rates: { w1: { percent: 30 } } })
      await p.set(held, { looks: { w1: { share: 55 } } })
      await undo(second)
      expect(await undo(first)).toEqual(['changed'])
      expect(await p.state(old)).not.toContain('w1')
      const { rows } = await db.owner.query<{ id: string }>(
        `select id from record where project_id = $1 and type = 'seam' and deleted_at is null`,
        [at.projectId],
      )
      expect(rows.map(({ id }) => id).toSorted()).toEqual([old, held].toSorted())
    } finally {
      await db.close()
    }
  })
})
