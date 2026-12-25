// Undoing what a rule table gave (decision 0030 §4, §6): every cell of the table there, its examples, and the sequences
// of the two reviews of the design by their names. The rule is, unless said otherwise: from 2 inches on, 10, N-1.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { compileRecords } from '../../src/index.ts'
import { change } from '../support.ts'
import { FILLED_DEFINITION, SEAM } from '../records/filled-types.ts'
import { brokenIn, filledProject, openFilledDatabase, stayed } from './filled-world.ts'
import type { FilledProject } from './filled-world.ts'
import { changed, erased, row, undoing } from './write-world.ts'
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

const w1 = (percent: number, more: object = {}): object => ({ rates: { w1: { percent } }, ...more })
const share = (value: number | null): object => ({ looks: { w1: { share: value } } })
const RULE = w1(10, { size_min: 2 })
const FLAT = { size_min: 2, flat: 10 }

/** Undoes and gives what the record is then, and what stays: 'size 5 | w1 10 N-1 # changed size'. */
async function undone(id: string, operation: string): Promise<{ id: string; is: string }> {
  const undo = await p.undo(operation)
  const told = stayed.get(undo) ?? undo
  // whatever undoing leaves, the history tells it again
  expect(await brokenIn(db, p.at)).toEqual([])
  const state = (await p.state(id)).replace(' | flat 100 -', '')
  return { id: undo, is: told === '' ? state : `${state} # ${told}` }
}

/** The row of a rule as it is changed; the numbers stay. */
const rewrite = async (norm: string, values: object): Promise<string> => p.set(norm, values)

describe('the table of §6: a criterion comes back', () => {
  it('the pair is whole and the criteria are in place: as it was before', async () => {
    const id = await p.seam({ size: 2 })
    await p.norm(w1(10, { size_min: 3 }))
    const op = await p.set(id, { size: 4 })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
    const first = await undone(id, op)
    expect(first.is).toBe('size 2')
    // and that undone as well, twice
    const second = await undone(id, first.id)
    expect(second.is).toBe('size 4 | w1 10 N-1')
    expect((await undone(id, second.id)).is).toBe('size 2')
  })

  it('whole, and another criterion was changed since: by the rules of today', async () => {
    await p.norm(RULE)
    await p.norm(w1(30, { grade: 'left' }))
    const id = await p.seam({ size: 1 })
    const op = await p.set(id, { size: 4 })
    // the higher rule fits and the value is written by it
    await p.set(id, { grade: 'right' })
    expect((await undone(id, op)).is).toBe('size 1')
    // with a rule for the grade the old pair, which was empty, would be wrong
    const other = await p.seam({ size: 1 })
    const again = await p.set(other, { size: 4 })
    const norm = await p.norm(w1(10, { grade: 'right' }))
    await p.set(other, { grade: 'right' })
    expect(await p.state(other)).toBe('size 4 | flat 100 - | w1 10 N-1')
    expect((await undone(other, again)).is).toBe('size 1 | w1 10 N-3 # changed looks.share[w1]')
    expect(norm).not.toBe('')
  })

  it('not whole, and a person wrote it since: it stays', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 1 })
    const op = await p.set(id, { size: 4 })
    await p.set(id, share(60))
    expect((await undone(id, op)).is).toBe('size 1 | w1 60 - # changed looks.share[w1]')
  })

  it('not whole, and a rule wrote it since: by the rules of today', async () => {
    const norm = await p.norm(RULE)
    const id = await p.seam({ size: 1, grade: 'left' })
    const op = await p.set(id, { size: 4 })
    await rewrite(norm, w1(15))
    await p.set(id, { grade: 'right' })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 15 N-1')
    expect((await undone(id, op)).is).toBe('size 1')
  })

  it('and the person had written the value before: it comes back whatever the criteria are', async () => {
    await p.norm(RULE)
    await p.norm(w1(30, { grade: 'left' }))
    const id = await p.seam({ size: 4, ...share(50) })
    const op = await p.set(id, { size: 5, ...share(null) })
    await p.set(id, { words: 'x' })
    expect((await undone(id, op)).is).toBe('size 4 | w1 50 -')
  })
})

describe('the table of §6: no criterion comes back', () => {
  it('a person wrote the value, and it is whole: as it was before', async () => {
    const norm = await p.norm(RULE)
    const id = await p.seam({ size: 4 })
    const op = await p.set(id, share(50))
    // another rate of the rule since: the person gets back what they saw
    await rewrite(norm, w1(20))
    const back = await undone(id, op)
    expect(back.is).toBe('size 4 | w1 10 N-1')
    expect(await p.history(back.id)).toEqual([
      ...['looks.share[w1] 50>10', 'looks.share_rule[w1] ->N-1 engine'],
    ])
  })

  it('a person wrote it, and it is not whole: it stays', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 4 })
    const op = await p.set(id, share(50))
    await p.set(id, share(60))
    const back = await undone(id, op)
    expect(back).toEqual({ id: 'nothing', is: 'size 4 | w1 60 - # changed looks.share[w1]' })
  })

  it('the engine wrote it with a criterion that stays: so does the pair, and both are told', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 1 })
    const op = await p.set(id, { size: 4 })
    await p.set(id, { size: 5 })
    const back = await undone(id, op)
    expect(back).toEqual({
      ...{ id: 'nothing', is: 'size 5 | w1 10 N-1 # changed size,looks.share[w1]' },
    })
  })
})

describe('the table of §6: rules put to a record that stood', () => {
  /** An operation that wrote only the pair: 'turn' makes the rule run, and is taken out of the history. */
  async function applied(id: string): Promise<string> {
    const op = await p.set(id, { turn: 1 })
    await db.owner.query('alter table record_change disable trigger user')
    await db.owner.query(`delete from record_change where operation_id = $1 and path = 'turn'`, [
      op,
    ])
    await db.owner.query('alter table record_change enable trigger user')
    await db.owner.query(`update record set data = data - 'turn' where id = $1`, [id])
    return op
  }

  it('whole and in place: as before', async () => {
    const id = await p.seam({ size: 4 })
    await p.norm(RULE)
    const op = await applied(id)
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
    expect((await undone(id, op)).is).toBe('size 4')
  })

  it('whole, and a criterion has changed since: it stays, although it is the same rate', async () => {
    const id = await p.seam({ size: 4 })
    await p.norm(RULE)
    const op = await applied(id)
    await p.set(id, { size: 5 })
    expect(await undone(id, op)).toEqual({
      ...{ id: 'nothing', is: 'size 5 | w1 10 N-1 # changed looks.share[w1]' },
    })
  })

  it('not whole: it stays, whoever wrote it', async () => {
    await p.norm(RULE)
    const [typed, emptied] = [
      await p.seam({ size: 4, ...share(1) }),
      await p.seam({ size: 4, ...share(1) }),
    ]
    for (const id of [typed, emptied]) await p.set(id, share(null))
    const [a, b] = [await applied(typed), await applied(emptied)]
    await p.set(typed, share(50))
    await p.set(emptied, { size: 1 })
    expect((await undone(typed, a)).is).toBe('size 4 | w1 50 - # changed looks.share[w1]')
    // empty as it was before the rule came: nothing of it is left to tell
    expect((await undone(emptied, b)).is).toBe('size 1')
  })
})

describe('the examples of §6', () => {
  it('1: the rule came after the record, nobody touched it since', async () => {
    const id = await p.seam({ size: 2 })
    await p.norm(RULE)
    const op = await p.set(id, { size: 4 })
    // 2 inches fit the rule as well: the old state is what the person saw
    expect((await undone(id, op)).is).toBe('size 2')
  })

  it('2 (first review, 1): somebody made it 5 inches since', async () => {
    const id = await p.seam({ size: 2 })
    await p.norm(RULE)
    const op = await p.set(id, { size: 4 })
    await p.set(id, { size: 5 })
    expect(await undone(id, op)).toEqual({
      ...{ id: 'nothing', is: 'size 5 | w1 10 N-1 # changed size,looks.share[w1]' },
    })
  })

  it('3 (first review, 2): 50 by hand, then 1 inch, then the 50 undone', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 4 })
    const op = await p.set(id, share(50))
    await p.set(id, { size: 1 })
    const back = await undone(id, op)
    expect(back.is).toBe('size 1 # changed looks.share[w1]')
    // what was worked out in its place asks for the same right when it is undone
    expect(await p.history(back.id)).toEqual(['looks.share[w1] 50>-'])
    expect((await undone(id, back.id)).is).toBe('size 1 | w1 50 -')
  })

  it('4: 50 by hand, 60 by somebody else', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 4 })
    const op = await p.set(id, share(50))
    await p.set(id, share(60))
    expect((await undone(id, op)).is).toBe('size 4 | w1 60 - # changed looks.share[w1]')
  })

  it('5: a rule for 5 inches came since and was put to the record', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 4 })
    const op = await p.set(id, { size: 5 })
    await p.norm(w1(20, { size_min: 5 }))
    await p.set(id, { turn: 1 })
    expect(await p.state(id)).toBe('size 5 | flat 100 - | w1 20 N-2')
    expect((await undone(id, op)).is).toBe('size 4 | w1 10 N-1')
  })
})

describe('whose default it is (§4)', () => {
  it('is known at every step of 50, undone, done again, undone', async () => {
    const rule = { flat: 20, size_min: 9 }
    await p.norm(rule)
    /** Whether a rule may write over it, tried on the record and put back. */
    const isFree = async (id: string): Promise<boolean> => {
      const op = await p.set(id, { size: 9 })
      const state = await p.state(id)
      await p.undo(op)
      return state === 'size 9 | flat 20 N-1'
    }
    const id = await p.seam({ size: 1 })
    expect(await isFree(id)).toBe(true)
    const typed = await p.set(id, { flat: 50 })
    const first = await p.undo(typed)
    expect([await p.state(id), await isFree(id)]).toEqual(['size 1 | flat 100 -', true])
    const second = await p.undo(first)
    expect([await p.state(id), await isFree(id)]).toEqual(['size 1 | flat 50 -', false])
    await p.undo(second)
    expect([await p.state(id), await isFree(id)]).toEqual(['size 1 | flat 100 -', true])
  })

  it("is nobody's when undoing has worked it out, and the person's when undoing brought theirs back", async () => {
    await p.norm(FLAT)
    const worked = await p.seam({ size: 4 })
    const op = await p.set(worked, { flat: 50 })
    await p.set(worked, { size: 1 })
    await p.undo(op)
    expect(await p.state(worked)).toBe('size 1 | flat 100 -')
    await p.set(worked, { size: 4 })
    expect(await p.state(worked)).toBe('size 4 | flat 10 N-1')

    const typed = await p.seam({ size: 4, flat: 100 })
    const over = await p.set(typed, { flat: 50 })
    await p.undo(over)
    await p.set(typed, { size: 5 })
    expect(await p.state(typed)).toBe('size 5 | flat 100 -')
  })
})

describe('the second review', () => {
  const flatState = async (id: string): Promise<string> => p.state(id)

  it('A: a 100 typed over what undoing had worked out stays when that undoing is undone', async () => {
    await p.norm(FLAT)
    const id = await p.seam({ size: 4 })
    const typed = await p.set(id, { flat: 50 })
    await p.set(id, { size: 1 })
    const back = await p.undo(typed)
    expect(await flatState(id)).toBe('size 1 | flat 100 -')
    await p.set(id, { flat: 60 })
    await p.set(id, { flat: 100 })
    const again = await p.undo(back)
    expect([again, stayed.get(again)]).toEqual(['nothing', 'changed flat'])
    expect(await flatState(id)).toBe('size 1 | flat 100 -')
    // and it is the person's
    await p.set(id, { size: 4 })
    expect(await flatState(id)).toBe('size 4 | flat 100 -')
  })

  it('B: a 50 typed by the second person stays when the 50 of the first one is undone', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 4 })
    const second = await db.person(p.at, ['opener'])
    const op = await p.set(id, share(50))
    await p.set(id, share(60), second)
    await p.set(id, { size: 5 }, second)
    await p.set(id, share(50), second)
    expect(await undone(id, op)).toEqual({
      ...{ id: 'nothing', is: 'size 5 | w1 50 - # changed looks.share[w1]' },
    })
  })

  it('B2: undone one after the other from the last one, everything comes back', async () => {
    const id = await p.seam({ size: 4 })
    const [a, b] = [await p.set(id, share(50)), await p.set(id, share(60))]
    expect((await undone(id, b)).is).toBe('size 4 | w1 50 -')
    expect((await undone(id, a)).is).toBe('size 4')
  })

  it('C: nothing is worked out for an item that is out of use', async () => {
    await p.norm({ size_min: 2, rates: { w1: { percent: 10 } } })
    const id = await p.seam({ size: 1 })
    // as it was while the item could be used
    await db.owner.query(
      `update record set data = data || '{"looks": {"w_old": {"share": 40, "share_rule": "N-1"}}}' where id = $1`,
      [id],
    )
    await p.set(id, { size: 4 })
    const op = await p.set(id, { looks: { w_old: { share: 50 } } })
    await p.set(id, { size: 1 })
    const undo = await p.undo(op)
    expect([undo, stayed.get(undo)]).toEqual(['nothing', 'changed looks.share[w_old]'])
    expect(await p.state(id)).toBe('size 1 | flat 100 - | w_old 50 -')
  })

  it('C, with the criteria in place: it does come back as it was', async () => {
    const id = await p.seam({ size: 1 })
    await db.owner.query(
      `update record set data = data || '{"looks": {"w_old": {"share": 40, "share_rule": "N-1"}}}' where id = $1`,
      [id],
    )
    const op = await p.set(id, { looks: { w_old: { share: 50 } } })
    await p.undo(op)
    expect(await p.state(id)).toBe('size 1 | flat 100 - | w_old 40 N-1')
  })

  it('a rate of today that is the same by another rule is not the one the operation left', async () => {
    const id = await p.seam({ size: 2 })
    const norm = await p.norm(RULE)
    const op = await p.set(id, { size: 4 })
    // the same 10, by the second rule
    await p.did([erased('norm', norm, 1)])
    await p.norm(RULE)
    await p.set(id, { turn: 1 })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-2')
    expect((await undone(id, op)).is).toBe('size 2 | w1 10 N-2 # changed looks.share[w1]')
  })

  it('D: when only the number was written, only the number is told', async () => {
    await p.norm({ size_min: 2, flat: 100 })
    const id = await p.seam({ size: 1 })
    const op = await p.set(id, { size: 4 })
    expect(await p.history(op)).toEqual(['flat_rule ->N-1 engine', 'size 1>4'])
    await p.set(id, { size: 5 })
    const undo = await p.undo(op)
    expect([undo, stayed.get(undo)]).toEqual(['nothing', 'changed size,flat_rule'])
    // whoever does not see it is told of nothing but the size
    const half = await db.person(p.at, ['half_blind'])
    const told = await p.undo(op, half)
    expect([told, stayed.get(told)]).toEqual(['nothing', 'changed size'])
  })

  it('G: a value worked out like the one a person typed is theirs, and is not written over', async () => {
    await p.norm(FLAT)
    const id = await p.seam({ size: 4 })
    const op = await p.set(id, { flat: 100 })
    await p.set(id, { size: 1 })
    await p.undo(op)
    await p.set(id, { size: 4 })
    expect(await p.state(id)).toBe('size 4 | flat 100 -')
  })
})

describe('what else is undone', () => {
  it('a value and a criterion that a person wrote together come back together', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 4 })
    const op = await p.set(id, { size: 1, ...share(70) })
    expect((await undone(id, op)).is).toBe('size 4 | w1 10 N-1')
  })

  it('a record that was opened goes as a whole, and comes back as it went', async () => {
    await p.norm(RULE)
    const made = row('seam', { seam_no: 'O', size: 4 })
    const op = await p.did([made])
    const gone = await p.undo(op)
    await p.norm(w1(90))
    await p.undo(gone)
    expect(await p.state(made.id)).toBe('size 4 | flat 100 - | w1 10 N-1')
  })

  it('a record that was thrown away comes back as it went', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 4 })
    const op = await p.did([erased('seam', id, 1)])
    await p.norm(w1(90))
    await p.undo(op)
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
  })

  it('a change that touches nothing of a rule leaves the pair alone', async () => {
    await p.norm(RULE)
    const id = await p.seam({ size: 4, words: 'a' })
    const op = await p.set(id, { words: 'b' })
    await p.norm(w1(90))
    expect((await undone(id, op)).is).toBe('size 4 | w1 10 N-1')
  })

  it('many records at once, each by what it is', async () => {
    await p.norm(RULE)
    const ids = [await p.seam({ size: 1 }), await p.seam({ size: 1 }), await p.seam({ size: 1 })]
    const op = await p.did(ids.map((id) => changed('seam', id, 1, { size: 4 })))
    const [, b = '', c = ''] = ids
    await p.set(b, share(60))
    await p.set(c, { size: 6 })
    await p.undo(op)
    expect(await Promise.all(ids.map(p.state))).toEqual([
      ...[
        'size 1 | flat 100 -',
        'size 1 | flat 100 - | w1 60 -',
        'size 6 | flat 100 - | w1 10 N-1',
      ],
    ])
  })
})

describe('people who see less or may do less', () => {
  it('undo their own change of a criterion, and the rate they do not see follows', async () => {
    await p.norm({ ...FLAT, ...RULE })
    const hand = await db.person(p.at, ['blind_hand'])
    const id = await p.seam({ size: 1 })
    const op = await p.set(id, { size: 4 }, hand)
    expect(await p.state(id)).toBe('size 4 | flat 10 N-1 | w1 10 N-1')
    const back = await p.undo(op, hand)
    expect([await p.state(id), stayed.get(back)]).toEqual(['size 1 | flat 100 -', ''])

    // it was changed since: it is worked out, or stays, and they are told of neither
    const once = await p.set(id, { size: 4 }, hand)
    await p.set(id, { flat: 33 })
    const more = await p.undo(once, hand)
    expect([await p.state(id), stayed.get(more)]).toEqual(['size 1 | flat 33 -', ''])
  })

  it('do not undo a rate somebody typed when they may not write it, nor what came in its place', async () => {
    await p.norm(RULE)
    const hand = await db.person(p.at, ['hand'])
    const id = await p.seam({ size: 4 })
    const op = await p.set(id, share(50))
    expect(await p.undo(op, hand)).toBe('forbidden')
    await p.set(id, { size: 1 })
    const back = await p.undo(op)
    expect(await p.state(id)).toBe('size 1 | flat 100 -')
    // undoing that would bring the 50 back
    expect(await p.undo(back, hand)).toBe('forbidden')
  })
})

describe('a rule of today whose value the field does not take', () => {
  it('leaves what stands: the old value does not come back beside criteria it is not of', async () => {
    const at = ['record_types', 'seam', 'fields', 'flat']
    const tight = change(
      FILLED_DEFINITION,
      { at: [...at, 'max'], set: 40 },
      { at: [...at, 'default'], remove: true },
    )
    const own = await openFilledDatabase(tight)
    try {
      const q = await filledProject(own)
      await q.norm({ size_min: 2, size_max: 5, flat: 10 })
      await q.norm({ grade: 'right', flat: 20 })
      const id = await q.seam({ size: 4 })
      const op = await q.set(id, { grade: 'right' })
      expect(await q.state(id)).toBe('size 4 | flat 20 N-2')
      await q.norm({ size_min: 7, flat: 90 })
      await q.set(id, { size: 8 })
      // without the grade only the last rule fits, and 10 was for the smaller size
      const undo = await q.undo(op)
      expect([await q.state(id), stayed.get(undo)]).toEqual([
        ...['size 8 | flat 20 N-2', 'changed flat'],
      ])
    } finally {
      await own.close()
    }
  })
})

describe('the old value does not fit any more', () => {
  it('stays, both halves, and says why', async () => {
    const id = await p.seam({ size: 4, ...share(90) })
    const op = await p.set(id, share(20))
    const tight = change(FILLED_DEFINITION, {
      at: ['record_types', 'seam', 'field_groups', 'looks', 'fields', 'share'],
      set: { ...SEAM.field_groups.looks.fields.share, max: 40 },
    })
    const undid = await db.write(p.at, p.boss, (tx, writer) =>
      undoing(op)(tx, { ...writer, models: compileRecords(tight) }),
    )
    expect(undid).toMatchObject({
      ...{ outcome: 'reverted', operationId: null },
      skipped: [{ code: 'invalid', fields: [{ path: 'looks.share', item: 'w1' }] }],
    })
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 20 -')
  })
})
