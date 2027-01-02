// A cell of a file that names several records of a list of links (decision 0034 §3, §4a; 8-7d), against a real database:
// what the comparison says of it, that no number of a text is lost in silence, and that all of it can be undone. The
// types are made up.
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  bindTexts,
  checkBind,
  compareRows,
  compileRecords,
  importingAccess,
  operationOfRun,
  textGroups,
} from '../../src/index.ts'
import type { Cell, ChangedCell, CompareAnswer, Undid } from '../../src/index.ts'
import type { NewRow, RequestRow } from '../../src/records/write/index.ts'
import { f } from '../records/made-up.ts'
import { randomFrom } from '../records/random.ts'
import { change, role } from '../support.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  openWriteDatabase,
  opening,
  refusalsOf,
  row,
  undoing,
  WRITE_DEFINITION,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const all = ['read', 'create', 'update', 'delete', 'import']
const number = f('text', { required: true })
const DEFINITION = change(
  WRITE_DEFINITION,
  // two companies may have one with the same number
  {
    at: ['record_types', 'tag'],
    set: {
      ...{ label, module: 'jobs', key: ['no', 'owner'], party_field: 'owner' },
      fields: { no: number, owner: f('party') },
    },
  },
  {
    at: ['record_types', 'sheet'],
    set: {
      ...{ label, module: 'jobs', key: ['no'] },
      fields: {
        ...{ no: number, words: f('text') },
        tags: f('link', { to: 'tag', many: true }),
        // each link says something of its own
        loads: f('link', { to: 'tag', many: true, through: { amount: f('number') } }),
      },
    },
  },
  {
    at: ['imports'],
    set: {
      sheets: { label, record_type: 'sheet', mode: 'upsert', match: ['no'], columns: {} },
    },
  },
  { at: ['roles', 'main'], set: role({ records: { sheet: all, tag: all } }) },
  // every sheet, and the tags of their own company
  {
    at: ['roles', 'near'],
    set: role({ party_scope: 'own', records: { tag: ['read'] } }),
  },
  { at: ['roles', 'sheets'], set: role({ records: { sheet: all } }) },
  {
    at: ['roles', 'blind'],
    set: role({ records: { sheet: all, tag: all }, hidden_fields: { sheet: ['tags'] } }),
  },
)
const MODELS = compileRecords(DEFINITION)

let db: WriteDatabase
let at: WriteProject
let main: Writer
/** Sees no tag but those of `them`. */
let near: Writer
const ids = { one: '', two: '', three: '', theirs: '', ours: '' }
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  main = await db.person(at, ['main'])
  near = await db.person(at, ['sheets', 'near'], at.them)
  for (const name of Object.keys(ids) as (keyof typeof ids)[]) ids[name] = randomUUID()
  await did([
    row('tag', { no: 'T-1', owner: at.us }, ids.one),
    row('tag', { no: 'T-2', owner: at.us }, ids.two),
    row('tag', { no: 'T-3' }, ids.three),
    row('tag', { no: 'T-7', owner: at.them }, ids.theirs),
    row('tag', { no: 'T-7', owner: at.us }, ids.ours),
  ])
})
afterEach(async () => {
  expect(await brokenRules(db.owner, at, MODELS)).toEqual([])
})

const ref = (text: string, chosen?: Readonly<Record<string, string>>): Cell =>
  chosen === undefined ? { ref: text } : { ref: text, chosen }
type Cells = Readonly<Record<string, Cell>>
async function compared(cells: Cells, who = main): Promise<CompareAnswer> {
  const answer = await db.write(at, who, (tx, writer) =>
    compareRows(
      tx,
      writer,
      {
        type: 'sheet',
        file: {
          ...{ importId: 'sheets', runId: null, opens: [], standIn: {} },
          rows: [{ row: 1, as: null, cells: { no: { value: 'S-1' }, ...cells } }],
        },
      },
      {
        importingAccess,
        mayReplace: () => true,
        operationOf: operationOfRun,
        openMark: () => null,
      },
    ),
  )
  const [one] = answer.ok ? answer.rows : []
  if (one === undefined) throw new Error('no answer')
  return one
}
const cellOf = (answer: CompareAnswer): ChangedCell => {
  const [cell] = answer.is === 'differs' ? answer.cells : []
  if (cell === undefined) throw new Error(answer.is)
  return cell
}

async function did(rows: readonly RequestRow[], who = main): Promise<string> {
  const wrote = await db.write(at, who, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
const sheet = (tags: string | null, values: object = {}): NewRow => ({
  ...row('sheet', { no: 'S-1', ...values }),
  ...(tags === null ? {} : { texts: { tags } }),
})
const update = async (id: string, changes: object, tags?: string): Promise<RequestRow> => ({
  ...{ op: 'update', type: 'sheet', id, version: (await recordOf(db.owner, id)).version, changes },
  ...(tags === undefined ? {} : { texts: { tags } }),
})
const refused = async (what: RequestRow, who = main): Promise<readonly unknown[]> =>
  writtenOf(await db.write(at, who, opening([what]))).refused.flatMap(({ fields }) => fields)
async function undo(operation: string): Promise<Extract<Undid, { outcome: 'reverted' }>> {
  const undid = await db.write(at, main, undoing(operation))
  if (undid.outcome !== 'reverted') throw new Error(undid.outcome)
  return undid
}
const add = (...to: readonly string[]): { add: readonly object[]; remove: readonly string[] } => ({
  ...{ add: to.map((id) => ({ id })), remove: [] },
})
/** What is linked, and the text. */
const standing = async (id: string): Promise<readonly string[]> => {
  const { data, links } = await recordOf(db.owner, id)
  const { tags } = (data['$text'] ?? {}) as Record<string, string>
  const linked = links.map(({ to_id: to }) => to).sort()
  return [...linked, ...(tags === undefined ? [] : [`? ${tags}`])]
}
const textLeft = (...left: string[]): readonly object[] => [
  { path: 'tags', code: 'text_left', left },
]

describe('the cell of a list', () => {
  it.each([
    'T-1, T-2',
    'T-1; T-2;',
    'T-1\r\nT-2',
    'T-1/T-2',
    't-1 + T-2 & T-1',
    'T-1 / us, T-2 / us',
  ])('%j is both, each once', async (text) => {
    expect(await compared({ tags: ref(text) })).toMatchObject({
      ...{ is: 'new', links: { tags: [ids.one, ids.two] }, texts: {}, kept: [], many: [] },
    })
  })

  it('is one where the whole of it is a number', async () => {
    const whole = randomUUID()
    await did([row('tag', { no: 'T-1, T-2', owner: at.us }, whole)])
    expect((await compared({ tags: ref('T-1, T-2') })).links).toEqual({ tags: [whole] })
  })

  it('links nothing and stays whole as soon as one is not known', async () => {
    for (const text of ['T-1, T-9', 'T-9', 'T-1/T-9', 'T-7, T-9'])
      expect(await compared({ tags: ref(text) })).toMatchObject({
        ...{ is: 'new', links: {}, texts: { tags: text }, many: [], kept: [] },
      })
    expect((await compared({ tags: ref('T-1\nT-9') })).texts).toEqual({ tags: 'T-1; T-9' })
    // where each link says something of its own no text stands
    expect(await compared({ loads: ref('T-1, T-9') })).toMatchObject({
      ...{ links: {}, texts: {}, kept: [{ path: 'loads', text: 'T-1, T-9' }] },
    })
  })

  it('asks of each part that several are called by, and takes what was chosen', async () => {
    const text = 'T-1, T-7, t-7'
    const asked = await compared({ tags: ref(text) })
    expect(asked).toMatchObject({ is: 'new', links: {}, texts: {}, many: [{ text: 'T-7' }] })
    // some of the links would look like all the cell says
    expect(asked.links).toEqual({})
    expect(asked.many).toHaveLength(1)
    expect([...(asked.many[0]?.ids ?? [])].sort()).toEqual([ids.ours, ids.theirs].sort())
    const done = await compared({ tags: ref(text, { 'T-7': ids.ours }) })
    expect(done).toMatchObject({ links: { tags: [ids.one, ids.ours] }, many: [] })
    // an id of nothing is no answer
    expect(await compared({ tags: ref(text, { 'T-7': randomUUID() }) })).toEqual(asked)
  })

  it('brings only the links that are missing, and is the same the second time', async () => {
    const one = sheet(null, { tags: { add: [{ id: ids.one }] } })
    await did([one])
    const file = { tags: ref('T-1, T-7; T-2', { 'T-7': ids.ours }) }
    const answer = await compared(file)
    expect(cellOf(answer)).toMatchObject({
      ...{ path: 'tags', now: { value: [ids.one] }, next: { value: [ids.ours, ids.two] } },
    })
    await did([await update(one.id, { tags: add(ids.ours, ids.two) })])
    expect(await compared(file)).toMatchObject({ is: 'same' })
    // nor is it asked again which one was meant
    expect(await compared({ tags: ref('T-1, T-7') })).toMatchObject({ is: 'same', many: [] })
  })

  it('takes no text beside a link, nor beside one the person does not see', async () => {
    const one = sheet(null, { tags: { add: [{ id: ids.one }] } })
    await did([one])
    for (const who of [main, near]) {
      const kept = [{ path: 'tags', text: 'T-9' }]
      expect(await compared({ tags: ref('T-9') }, who)).toMatchObject({
        is: 'same',
        texts: {},
        kept,
      })
    }
    await did([await update(one.id, { words: 'x' }, 'T-9')], near)
    expect(await standing(one.id)).toEqual([ids.one])
    // a link they see goes beside it all the same
    expect(cellOf(await compared({ tags: ref('T-7') }, near))).toMatchObject({
      ...{ now: null, next: { value: [ids.theirs] } },
    })
  })

  it('never tells one they do not see from one there is not, in no part', async () => {
    const said = async (text: string, hidden: string): Promise<string> =>
      JSON.stringify(await compared({ tags: ref(text) }, near)).replaceAll(hidden, '*')
    for (const around of ['*', 'T-7, *', '*; T-7', 'T-7/*', '* + T-7', '*, T-8'])
      for (const hidden of ['T-1', 'T-3 / us'])
        expect(await said(around.replace('*', hidden), hidden)).toBe(
          await said(around.replace('*', 'T-5'), 'T-5'),
        )
    const [theirs, none] = await Promise.all(
      [ids.ours, randomUUID()].map((id) => compared({ tags: ref('T-7', { 'T-7': id }) }, near)),
    )
    expect(theirs).toEqual(none)
    expect(theirs?.links).toEqual({ tags: [ids.theirs] })
  })
})

describe('a text that names several', () => {
  it('is not lost to a link to one of them, unless that is agreed to', async () => {
    const one = sheet('T-1, T-2, T-9')
    await did([one])
    for (const tags of [add(ids.one), { replace: [{ id: ids.one }] }])
      expect(await refused(await update(one.id, { tags }))).toEqual(textLeft('T-2', 'T-9'))
    expect(await standing(one.id)).toEqual(['? T-1, T-2, T-9'])
    // agreed to another text than stands there by now
    const other = { ...add(ids.one), drops: 'T-1, T-2' }
    expect(await refused(await update(one.id, { tags: other }))).toEqual(textLeft('T-2', 'T-9'))
    const agreed = await did([
      await update(one.id, { tags: { ...add(ids.one), drops: 'T-1, T-2, T-9' } }),
    ])
    expect(await standing(one.id)).toEqual([ids.one])
    await undo(agreed)
    expect(await standing(one.id)).toEqual(['? T-1, T-2, T-9'])
  })

  it('is not lost either where another sign stands between the numbers', async () => {
    for (const [n, text] of [
      'T-1 T-9',
      'T-1 ve T-9',
      'T-1 | T-9',
      'T-1 - T-9',
      'T-1 (T-9)',
      'T-1 / T-X',
    ].entries()) {
      const one = sheet(text, { no: `S-${String(n + 1)}` })
      await did([one])
      expect(await refused(await update(one.id, { tags: add(ids.one) })), text).toEqual(
        textLeft(text),
      )
      // the same said of the whole list
      const tags = { replace: [{ id: ids.one }], drops: text }
      const agreed = await did([await update(one.id, { tags })])
      expect(await standing(one.id)).toEqual([ids.one])
      await undo(agreed)
      expect(await standing(one.id)).toEqual([`? ${text}`])
    }
  })

  it('goes unasked when it is the number of what is linked, or one word put right', async () => {
    for (const [n, text] of ['T-1', 'T1'].entries()) {
      const one = sheet(text, { no: `S-${String(n + 1)}` })
      await did([one])
      await did([await update(one.id, { tags: add(ids.one) })])
      expect(await standing(one.id)).toEqual([ids.one])
    }
  })

  it('goes unasked when every part of it is linked', async () => {
    const one = sheet('T-1/T-2; T-3')
    await did([one])
    await did([await update(one.id, { tags: add(ids.one, ids.two, ids.three) })])
    expect(await standing(one.id)).toHaveLength(3)
  })

  it('tells a number that is not seen like one there is not', async () => {
    const [one, two] = [sheet('T-7, T-1'), { ...sheet('T-7, T-5'), values: { no: 'S-2' } }]
    await did([one, two])
    const said = async ({ id }: NewRow): Promise<readonly unknown[]> =>
      refused(await update(id, { tags: add(ids.theirs) }), near)
    expect(await said(one)).toEqual(textLeft('T-1'))
    expect(await said(two)).toEqual(textLeft('T-5'))
  })

  it('is told to nobody who does not see the field', async () => {
    const blind = await db.person(at, ['blind'])
    const one = sheet('T-1, T-9')
    await did([one])
    const said = JSON.stringify(await refused(await update(one.id, { tags: add(ids.one) }), blind))
    expect(said).toContain('unknown_field')
    expect(said).not.toContain('T-9')
  })

  it('goes when the list is emptied, and stays when nothing is said of it', async () => {
    const one = sheet('T-1, T-9')
    await did([one])
    await did([await update(one.id, { tags: add(), words: 'x' })])
    expect(await standing(one.id)).toEqual(['? T-1, T-9'])
    const cleared = await did([await update(one.id, { tags: { replace: [] } })])
    expect(await standing(one.id)).toEqual([])
    await undo(cleared)
    expect(await standing(one.id)).toEqual(['? T-1, T-9'])
  })

  it('goes with the list only as it was seen, where that is said', async () => {
    const [one, two] = [sheet('T-1, T-9'), sheet('T-8', { no: 'S-2' })]
    await did([one, two])
    const clear = (drops: string): object => ({ tags: { replace: [], drops } })
    for (const seen of ['', 'T-1'])
      expect(await refused(await update(one.id, clear(seen)))).toEqual(textLeft('T-1', 'T-9'))
    expect(await refused(await update(two.id, clear('T-1, T-9')))).toEqual(textLeft('T-8'))
    await did([await update(one.id, clear('T-1, T-9'))])
    expect(await standing(one.id)).toEqual([])
    // nothing stands there any more
    await did([await update(one.id, { ...clear('T-1, T-9'), words: 'x' })])
  })

  it('a file says before what it would take away, and is refused without a yes', async () => {
    const one = sheet('T-1, T-9')
    await did([one])
    expect(cellOf(await compared({ tags: ref('T-1, T-2') }))).toMatchObject({
      ...{ now: { text: 'T-1, T-9' }, next: { value: [ids.one, ids.two] }, drops: ['T-9'] },
    })
    const full = cellOf(await compared({ tags: ref('T-1, T-2') }))
    expect(await refused(await update(one.id, { tags: add(ids.one, ids.two) }))).toEqual(
      textLeft(...(full.drops ?? [])),
    )
    await did([row('tag', { no: 'T-9', owner: at.us }, randomUUID())])
    expect(cellOf(await compared({ tags: ref('T-1, T-9') }))).not.toHaveProperty('drops')
  })
})

describe('undoing', () => {
  it('leaves the links where they are when the text they took the place of cannot come back', async () => {
    const one = sheet('T-1, T-9')
    await did([one])
    const wrote = await did([
      await update(one.id, { tags: { ...add(ids.one), drops: 'T-1, T-9' } }),
    ])
    await did([await update(one.id, { tags: add(ids.three) })])
    const { skipped } = await undo(wrote)
    expect(skipped.flatMap(({ code }) => code)).toEqual(['changed'])
    expect(await standing(one.id)).toEqual([ids.one, ids.three].sort())
  })

  it('takes the text of a file away again, and writes its history', async () => {
    const one = sheet(null)
    await did([one])
    const wrote = await did([await update(one.id, {}, 'T-1, T-9')])
    const { rows } = await db.owner.query<object>(
      `select path, item, link_id, old_value, new_value from record_change where operation_id = $1`,
      [wrote],
    )
    expect(rows).toEqual([
      { path: '@text.tags', item: null, link_id: null, old_value: null, new_value: 'T-1, T-9' },
    ])
    await undo(wrote)
    expect(await standing(one.id)).toEqual([])
  })
})

describe('linking a text on many records at once', () => {
  const asks = { type: 'sheet', path: 'tags', party: null }
  it('links one number in a list, and undoes it', async () => {
    const one = sheet('T-1')
    await did([one])
    const done = await db.write(at, main, async (tx, writer) => {
      const checked = await checkBind(tx, writer, { ...asks, text: 'T-1' })
      const target = checked.ok ? checked.candidates[0] : undefined
      if (!checked.ok || target === undefined) throw new Error('no tag')
      const frame = { requestId: randomUUID(), person: writer.userId, items: checked.items }
      return bindTexts(tx, writer, { ...asks, ...frame, text: 'T-1', target })
    })
    expect(done).toMatchObject({ outcome: 'bound', written: 1, skipped: [] })
    expect(await standing(one.id)).toEqual([ids.one])
    await undo(done.outcome === 'bound' ? (done.operationId ?? '') : '')
    expect(await standing(one.id)).toEqual(['? T-1'])
  })

  it('links a number that has a stroke in it, where its parts are not two records', async () => {
    const text = 'T-1/2026'
    const one = sheet(text)
    await did([one])
    const ask = (who: Writer, of: string): Promise<object> =>
      db.write(at, who, (tx, writer) => checkBind(tx, writer, { ...asks, text: of }))
    expect(await ask(main, text)).toMatchObject({ ok: true, total: 1 })
    const done = await bindTo(ids.three, text, one, { drops: text })
    expect(done).toMatchObject({ outcome: 'bound', written: 1, skipped: [] })
    expect(await standing(one.id)).toEqual([ids.three])
    expect(await ask(main, 'T-1/T-2')).toMatchObject({ ok: false, code: 'names_several' })
    // one they do not see is like one there is not
    expect(await ask(main, 'T-1/T-7')).toMatchObject({ ok: false, code: 'names_several' })
    expect(await ask(near, 'T-1/T-7')).toEqual(await ask(near, 'T-9/T-7'))
    expect(await ask(near, 'T-1/T-7')).toMatchObject({ ok: true })
  })

  const bindTo = (
    id: string,
    text: string,
    one: NewRow,
    more: { readonly drops?: string } = {},
  ): ReturnType<typeof bindTexts> =>
    db.write(at, main, (tx, writer) =>
      bindTexts(tx, writer, {
        ...{ ...asks, text, requestId: randomUUID(), person: writer.userId, ...more },
        ...{ target: { id, version: 1 }, items: [{ id: one.id, version: 1 }] },
      }),
    )
  const leavesOf = async (who: Writer, text: string, target: string): Promise<unknown> => {
    const checked = await db.write(at, who, (tx, writer) =>
      checkBind(tx, writer, { ...asks, text, target }),
    )
    return checked.ok ? checked.candidates.map(({ leaves }) => leaves) : checked
  }

  it('says what of the text would be gone, and links only once that is agreed to', async () => {
    for (const [n, [text, left]] of (
      [
        ['T-1/T-9', 'T-9'],
        ['T-1 T-9', 'T-1 T-9'],
        ['T 01 Rev 2', 'T 01 Rev 2'],
      ] as const
    ).entries()) {
      const one = sheet(text, { no: `S-${String(n + 1)}` })
      await did([one])
      expect(await leavesOf(main, text, ids.one)).toEqual([[left]])
      for (const more of [{}, { drops: 'T-1' }]) {
        expect(await bindTo(ids.one, text, one, more)).toMatchObject({
          ...{ outcome: 'bound', operationId: null, written: 0 },
          skipped: [{ id: one.id, fields: textLeft(left) }],
        })
        expect(await standing(one.id)).toEqual([`? ${text}`])
      }
      expect(await bindTo(ids.one, text, one, { drops: text })).toMatchObject({ written: 1 })
      expect(await standing(one.id)).toEqual([ids.one])
    }
    // the number itself leaves nothing
    await did([sheet('T-1', { no: 'S-9' })])
    expect(await leavesOf(main, 'T-1', ids.one)).toEqual([undefined])
  })

  it('tells what would be gone of a number that is not seen as of one there is not', async () => {
    await did([sheet('T-7/T-1'), sheet('T-7/T-5', { no: 'S-2' })])
    expect(await leavesOf(near, 'T-7/T-1', ids.theirs)).toEqual([['T-1']])
    expect(await leavesOf(near, 'T-7/T-5', ids.theirs)).toEqual([['T-5']])
    expect(await leavesOf(near, 'T-7/T-1', ids.one)).toEqual([])
  })

  it('refuses a text that names several, and gives no record for it', async () => {
    const text = 'T-1, T-2'
    const one = sheet(text)
    await did([one])
    const none = { ok: false, code: 'names_several', path: 'tags' }
    const target = { id: ids.one, version: 1 }
    const ask = (who: Writer, more = {}): Promise<unknown> =>
      db.write(at, who, (tx, writer) => checkBind(tx, writer, { ...asks, text, ...more }))
    expect(await ask(main)).toEqual(none)
    expect(await ask(main, { target: ids.one })).toEqual(none)
    expect(await ask(await db.person(at, ['blind']))).toEqual({ ok: false, code: 'unknown_field' })
    const bound = await db.write(at, main, (tx, writer) =>
      bindTexts(tx, writer, {
        ...{ ...asks, text, target, requestId: randomUUID(), person: writer.userId },
        items: [{ id: one.id, version: 1 }],
      }),
    )
    expect(bound).toEqual({ outcome: 'field_refused', refused: none })
    // it is counted among what is left all the same
    const groups = await db.write(at, main, (tx, writer) => {
      const grant = writer.access.record('sheet', 'read')
      if (grant === null) throw new Error('no grant')
      return textGroups(tx, writer, grant)
    })
    expect(groups.groups).toMatchObject([{ path: 'tags', kind: 'undefined', text, count: 1 }])
  })
})

it('never leaves a link beside a text, and loses no number that nobody let go', async () => {
  const random = randomFrom(87)
  const pick = (n: number): number => Math.floor(random() * n)
  const known = { 'T-1': ids.one, 'T-2': ids.two, 'T-3': ids.three } as const
  const names = [...Object.keys(known), 'T-9']
  const some = (from: readonly string[]): readonly string[] => from.filter(() => pick(2) === 0)
  const one = sheet(null)
  await did([one])
  const operations: string[] = []
  let [refusals, drops, gone] = [0, 0, 0]
  for (let n = 0; n < 120; n += 1) {
    const before = await recordOf(db.owner, one.id)
    const text = ((before.data['$text'] ?? {}) as Record<string, string>)['tags']
    const way = pick(6)
    /** Whether the person has said that what is not linked may go. */
    let isSaid = true
    if (way === 0 && operations.length > 0) {
      const undid = await db.write(at, main, undoing(operations[pick(operations.length)] ?? ''))
      if (undid.outcome === 'reverted' && undid.operationId !== null)
        operations.push(undid.operationId)
      // it takes back what it wrote itself, or says what it has left
    } else {
      const file = some(names).join([', ', '; ', '/', '+'][pick(4)])
      const linked = before.links.map(({ to_id: to }) => to)
      const isAll = text !== undefined && pick(2) === 0
      const targets = (isAll ? Object.keys(known).filter((no) => text.includes(no)) : some(names))
        .flatMap((name) => (name in known ? [known[name as keyof typeof known]] : []))
        .filter((id) => !linked.includes(id))
      const isAgreed = pick(2) === 0 && text !== undefined
      const isEmptied = way === 1
      const tags = isEmptied ? { replace: [] } : add(...targets)
      const wanted = { tags: isAgreed && !isEmptied ? { ...tags, drops: text } : tags }
      const isText = way > 3 && file !== ''
      const request = await update(one.id, isText ? {} : wanted, isText ? file : undefined)
      const wrote = writtenOf(await db.write(at, main, opening([request])))
      refusals += wrote.refused.length
      // another text from a file is shown beside the one that stands, cell by cell
      isSaid = isEmptied || isAgreed || isText
      if (wrote.operationId !== null) operations.push(wrote.operationId)
    }
    const after = await recordOf(db.owner, one.id)
    const left = ((after.data['$text'] ?? {}) as Record<string, string>)['tags']
    expect(left === undefined || after.links.length === 0, `step ${String(n)}`).toBe(true)
    if (text === undefined || left === text) continue
    gone += 1
    if (isSaid) {
      drops += 1
      continue
    }
    const now = new Set(after.links.map(({ to_id: to }) => to))
    const parts = text.split(/[,;/+]/u).map((part) => part.trim())
    expect(
      parts.filter((part) => !now.has(known[part as keyof typeof known])),
      `step ${String(n)}: ${text}`,
    ).toEqual(parts.length === 1 ? expect.anything() : [])
  }
  // all of it has happened
  expect(Math.min(refusals, drops, gone - drops)).toBeGreaterThan(0)
})
