// Undoing an upload after another one that wrote on the same records was undone as a whole (decision 0034 §2, item 4, of
// 1 January 2027): what that one wrote and what took it back is nobody's work. Whatever was done by hand still is.
import { randomUUID } from 'node:crypto'
import { placeNames } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  bindTexts,
  checkUndoRun,
  openRun,
  undoOperation,
  undoRun,
  writeChunk,
} from '../../src/index.ts'
import type { ImportRow, PartUndone } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { FILLED_DEFINITION, RULE } from '../records/filled-types.ts'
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
import { recordOf } from './write-checks.ts'
import { opening, openWriteDatabase, restored, row, undoing } from './write-world.ts'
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

/** Links the text on these records at once, as the list of texts does, and gives the operation. */
async function bind(
  db: WriteDatabase,
  at: WriteProject,
  who: Writer,
  asked: {
    type?: string
    path?: string
    name?: Record<string, string>
    to: string
    ids: readonly string[]
  },
): Promise<string> {
  const { type = 'crate', path = 'inside', name, to, ids } = asked
  const versioned = async (id: string): Promise<{ id: string; version: number }> => ({
    ...{ id, version: (await recordOf(db.owner, id)).version },
  })
  const items = await Promise.all(ids.map(versioned))
  const target = await versioned(to)
  const bound = await db.write(at, who, (tx, writer) =>
    bindTexts(tx, writer, {
      ...{ type, path, text: 'P-1', party: null, requestId: randomUUID(), person: who.userId },
      ...{ target, items, ...(name === undefined ? {} : { name }) },
    }),
  )
  if (bound.outcome !== 'bound' || bound.written !== ids.length || bound.operationId === null)
    throw new Error(JSON.stringify(bound))
  return bound.operationId
}
/** An ordinary undoing, of which nothing stays unless it is said; gives its operation. */
async function revert(
  db: WriteDatabase,
  at: WriteProject,
  who: Writer,
  operation: string,
  stays = 0,
): Promise<string> {
  const undid = await db.write(at, who, undoing(operation))
  if (undid.outcome !== 'reverted' || undid.skipped.length !== stays || undid.operationId === null)
    throw new Error(JSON.stringify(undid))
  return undid.operationId
}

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

  describe('whose texts were linked at once (decision 226)', () => {
    const TEXT = { texts: { inside: 'P-1' } }
    let line: ImportRow
    beforeEach(async () => {
      line = fresh(1, {})
      await upload([line])
    })
    const binds = (ids: readonly string[], who = boss): Promise<string> =>
      bind(db, at, who, { to: line.id, ids })
    const keys = async (): Promise<readonly unknown[]> =>
      (await live()).map((data) => data['crate_no'])

    it('takes back what it opened and what it changed once that is undone', async () => {
      const old = fresh(2, { words: '0' })
      await upload([old])
      const before = await live()
      const weld = { ...fresh(3, {}), ...TEXT }
      const first = await upload([weld, { ...(await changing(old.id, { words: '1' })), ...TEXT }])
      await revert(db, at, boss, await binds([weld.id, old.id]))
      expect((await live())[2]).toMatchObject({ $text: { inside: 'P-1' } })
      await undone(first)
      expect(await live()).toEqual(before)
    })

    it('leaves them while they are linked, also when they were linked again', async () => {
      const [a, b] = [
        { ...fresh(2, {}), ...TEXT },
        { ...fresh(3, {}), ...TEXT },
      ]
      const [first, second] = [await upload([a]), await upload([b])]
      await binds([a.id])
      await undone(first, ['changed'])
      // the undoing of it is undone: they are linked as before
      await revert(db, at, boss, await revert(db, at, boss, await binds([b.id])))
      await undone(second, ['changed'])
      expect(await keys()).toEqual(['C-1', 'C-2', 'C-3'])
    })

    it('goes once linking them again is undone as well', async () => {
      const weld = { ...fresh(2, {}), ...TEXT }
      const first = await upload([weld])
      let last = await binds([weld.id])
      for (let i = 0; i < 3; i += 1) last = await revert(db, at, boss, last)
      await undone(first)
      expect(await keys()).toEqual(['C-1'])
    })

    it('leaves one that linking them again has passed over: the whole of it stands', async () => {
      const [a, b] = [
        { ...fresh(2, {}), ...TEXT },
        { ...fresh(3, {}), ...TEXT },
      ]
      const first = await upload([a, b])
      const back = await revert(db, at, boss, await binds([a.id, b.id]))
      // another upload links the one, so that only the other one is linked again, and is undone
      const second = await upload([await changing(b.id, { inside: { id: line.id } })])
      await revert(db, at, boss, back, 1)
      await undone(second)
      await undone(first, ['changed', 'changed'])
    })

    it('leaves one the undoing could not take it back from', async () => {
      const [a, b] = [
        { ...fresh(2, {}), ...TEXT },
        { ...fresh(3, {}), ...TEXT },
      ]
      const first = await upload([a, b])
      const bound = await binds([a.id, b.id])
      const second = await upload([await changing(b.id, { inside: { id: a.id } })])
      await revert(db, at, boss, bound, 1)
      await undone(second)
      // the link of the linking stands there again, and nobody has written by hand
      await undone(first, ['changed'])
      expect(await keys()).toEqual(['C-1', 'C-3'])
    })

    it.each(['before', 'between', 'after'])(
      'leaves what was done by hand %s it, also when it was put back',
      async (when) => {
        const weld = { ...fresh(2, {}), ...TEXT }
        const first = await upload([weld])
        const byHand = async (): Promise<void> => {
          for (const note of ['x', null]) await up.edit(boss, weld.id, { note })
        }
        if (when === 'before') await byHand()
        const bound = await binds([weld.id])
        if (when === 'between') await byHand()
        await revert(db, at, boss, bound)
        if (when === 'after') await byHand()
        await undone(first, ['changed'])
      },
    )

    it('leaves them after any other change of many records, and after a link by hand', async () => {
      const [a, b] = [
        { ...fresh(2, {}), ...TEXT },
        { ...fresh(3, {}), ...TEXT },
      ]
      const [first, second] = [await upload([a]), await upload([b])]
      const rows = [a.id, line.id].map((id) => ({
        ...{ op: 'update', type: 'crate', id, version: 1, changes: { note: 'x' } },
      })) as Parameters<typeof opening>[0]
      const many = await db.write(at, boss, opening(rows))
      const edit = await up.edit(boss, b.id, { inside: { id: line.id } })
      for (const one of [many, edit])
        await revert(db, at, boss, one.outcome === 'written' ? (one.operationId ?? '') : '')
      const { rows: kinds } = await db.owner.query<{ kind: string }>(
        `select kind from operation where project_id = $1 and kind in ('edit', 'bulk_edit') order by kind`,
        [at.projectId],
      )
      expect(kinds.map(({ kind }) => kind)).toEqual(['bulk_edit', 'edit'])
      await undone(first, ['changed'])
      await undone(second, ['changed'])
    })

    it('of who may not delete goes after their own, and not after that of somebody else', async () => {
      const filler = await db.person(at, ['filler'])
      const [mine, touched] = [
        { ...fresh(2, {}), ...TEXT },
        { ...fresh(3, {}), ...TEXT },
      ]
      const [own, other] = [await upload([mine], filler), await upload([touched], filler)]
      await revert(db, at, filler, await binds([mine.id], filler))
      expect(await counted(own, filler)).toBe(0)
      expect(stayedIn(await up.undoAll(filler, own))).toEqual([])
      await revert(db, at, boss, await binds([touched.id]))
      expect(await counted(other, filler)).toBe('no')
      expect(stayedIn(await up.undoAll(filler, other))).toEqual(['forbidden'])
      await undone(other)
      expect(await keys()).toEqual(['C-1'])
    })
  })
})

describe('a slot of a link', () => {
  it('stays empty once somebody has emptied it, and the one beside it goes back', async () => {
    const slotted = f('link', { to: 'crate', many: true, slots: true, max: 2 }) as JsonObject
    const db = await openWriteDatabase(
      change(IMPORT_DEFINITION, {
        ...{ at: ['record_types', 'crate', 'fields', 'pair'], set: slotted },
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

      // a text in the second place, linked at once and taken back (decision 226)
      const two = { ...fresh(4, { pair: { set: [{ slot: 0, id: a.id }] } }) }
      const red = await send([{ ...two, texts: { 'pair[1]': 'P-1' } }])
      const name = placeNames(slotted)[1]?.full ?? {}
      const bound = await bind(db, at, boss, { path: 'pair[1]', name, to: b.id, ids: [two.id] })
      await revert(db, at, boss, bound)
      expect((await recordOf(db.owner, two.id)).data).toMatchObject({ $text: { 'pair[1]': 'P-1' } })
      expect(await up.check(boss, red)).toMatchObject({ response: { ok: true, changedSince: 0 } })
      expect(stayedIn(await up.undoAll(boss, red))).toEqual([])
      expect((await up.crates()).find(({ id }) => id === two.id)?.deleted).toBe(true)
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
      { at: ['rules'], set: [{ ...RULE, on: [...RULE.on, 'update:near'] }] },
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

      // the rule runs when a text is linked at once, and what it gave goes back with the link (decision 226)
      const [red, box] = [randomUUID(), row('box', { box_no: 'B-1' })]
      await p.did([box])
      const third = await upload([{ ...seam(red, 6, 0), texts: { near: 'P-1' } }])
      const given = await p.state(red)
      await p.set(norm, { rates: { w1: { percent: 40 } } })
      const bound = await bind(db, at, boss, {
        ...{ type: 'seam', path: 'near', to: box.id, ids: [red] },
      })
      expect(await p.state(red)).toContain('w1 40')
      await revert(db, at, boss, bound)
      expect(await p.state(red)).toBe(given)
      expect(await undo(third)).toEqual([])
      await expect(recordOf(db.owner, red)).rejects.toThrow('no record')
    } finally {
      await db.close()
    }
  })
})
