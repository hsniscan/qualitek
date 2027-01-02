// Values gathered from other records that a file writes in their place (`importable`, decision 0034 §5, X23, X24): an
// upload writes them and nobody else does, they are read like any other, and only their roles take them back.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { randomUUID } from 'node:crypto'
import {
  compareRows,
  compileRecords,
  importingAccess,
  listRecords,
  mayReplace,
  operationOfRun,
  optionCounts,
  filledCount,
  readHistory,
  readRecord,
  viewDefinition,
  writeRecords,
} from '../../src/index.ts'
import type { Access, ChunkWritten, CompareAnswer, Wrote } from '../../src/index.ts'
import { formDefinition } from '../../src/access/form-definition.ts'
import { isGroupOpen } from '../../src/tables/group-field.ts'
import { optionFields } from '../../src/tables/option-fields.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { brokenRules } from './write-checks.ts'
import { fresh, IMPORT_DEFINITION, next, uploadsOf } from './import-world.ts'
import type { Uploads } from './import-world.ts'
import { openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const every = ['read', 'create', 'update', 'delete', 'import']
const gathered = (field: string, who = ['checker']): object =>
  f('rollup', {
    ...{ from: 'inspection.crates', aggregate: 'latest', field, order_by: 'made_on' },
    ...{ importable: true, editable_by: who },
  })
const DEFINITION: JsonObject = change(
  IMPORT_DEFINITION,
  {
    at: ['record_types', 'inspection'],
    set: {
      ...{ label, module: 'jobs', key: ['inspection_no'] },
      fields: {
        inspection_no: f('sequence', { pattern: 'I-{000}' }),
        crates: f('link', { to: 'crate', many: true }),
        made_on: f('date', { happened: true }),
        outcome: f('choice', { options: 'colours' }),
        depth: f('number', { min: 0 }),
      },
    },
  },
  ...Object.entries({
    outcome: gathered('outcome'),
    checked_no: gathered('inspection_no'),
    checked_on: gathered('made_on'),
    // no file writes it: it stays as empty as it was
    counted: f('rollup', { from: 'inspection.crates', aggregate: 'count' }),
  }).map(([name, set]) => ({ at: ['record_types', 'crate', 'fields', name], set })),
  {
    at: ['record_types', 'crate', 'field_groups'],
    set: {
      looks: {
        label,
        repeat_over: 'sides',
        fields: { outcome: gathered('outcome'), depth: gathered('depth'), remark: f('text') },
      },
    },
  },
  {
    at: ['rules'],
    set: [
      {
        ...{ id: 'marks', label, record_type: 'crate', on: ['create', 'update:outcome'] },
        do: [{ set: { note: 'by rule', outcome: 'red' } }],
      },
    ],
  },
  {
    at: ['views', 'crates'],
    set: {
      ...{ type: 'grid', module: 'jobs', label, record_type: 'crate', edit: 'inline' },
      columns: ['crate_no', 'outcome', 'checked_no', 'checked_on', 'counted', 'group:looks'],
      new_row: { carry: ['outcome', 'note'] },
      imports: ['crates'],
    },
  },
  {
    at: ['views', 'form'],
    set: {
      type: 'form',
      module: 'jobs',
      label,
      record_type: 'crate',
      sections: [{ label, fields: ['crate_no', 'outcome', 'note'] }],
    },
  },
  { at: ['modules', 'jobs', 'menu'], set: ['crates'] },
  { at: ['imports', 'crates', 'columns'], set: { Outcome: 'outcome', Left: 'left.outcome' } },
  { at: ['roles', 'checker'], set: role({ records: { crate: every, box: ['read'] } }) },
  { at: ['roles', 'clerk'], set: role({ records: { crate: ['read', 'create', 'update'] } }) },
  {
    at: ['roles', 'blind'],
    set: role({
      records: { crate: every },
      hidden_fields: { crate: ['outcome', 'looks.outcome'] },
    }),
  },
)
const MODELS = compileRecords(DEFINITION)
const LOADED = {
  ...{ outcome: 'red', checked_no: 'ESKI/7', checked_on: '2025-03-04' },
  looks: { left: { outcome: 'blue', depth: 1.5 } },
}

let db: WriteDatabase
let at: WriteProject
let checker: Writer
let loader: Writer
let up: Uploads
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  checker = await db.person(at, ['checker'])
  loader = await db.person(at, ['loader'])
  up = uploadsOf(db, at)
})
const replyOf = (sent: ChunkWritten): Extract<ChunkWritten, { outcome: 'written' }>['response'] => {
  if (sent.outcome !== 'written') throw new Error(sent.outcome)
  return sent.response
}
async function loaded(
  who = checker,
  values: object = LOADED,
): Promise<{ id: string; run: string }> {
  const run = await up.open(who)
  const one = fresh(1, values)
  expect(replyOf(await up.send(who, run, 1, [one], { last: true })).refused).toEqual([])
  return { id: one.id, run }
}
const crate = async (id: string): Promise<JsonObject | undefined> =>
  (await up.crates()).find((one) => one.id === id)?.data
const problemsOf = (wrote: Wrote): JsonValue => JSON.parse(JSON.stringify(wrote)) as JsonValue
async function compared(
  who: Writer,
  cells: Readonly<Record<string, JsonValue>>,
): Promise<readonly CompareAnswer[]> {
  const said = Object.entries(cells).map(([path, value]) => [path, { value }] as const)
  const file = {
    ...{ importId: 'crates', runId: null, opens: [], standIn: {} },
    rows: [{ row: 1, as: null, cells: Object.fromEntries(said) }],
  }
  const parts = { importingAccess, mayReplace, operationOf: operationOfRun, openMark: () => null }
  const answer = await db.write(at, who, (tx, writer) =>
    compareRows(tx, writer, { type: 'crate', file }, parts),
  )
  if (!answer.ok) throw new Error(answer.code)
  return answer.rows
}

describe('an upload', () => {
  it('writes them into a new record and into one that is there, and starts no rule', async () => {
    const { id } = await loaded()
    // a number of another program does not follow the pattern of this one
    expect(await crate(id)).toEqual({ crate_no: 'C-1', ...LOADED })
    const run = await up.open(checker)
    await up.send(checker, run, 1, [next(id, 1, { looks: { right: { outcome: 'old' } } })])
    await up.send(checker, run, 2, [next(id, 1, { outcome: 'blue' })])
    const data = await crate(id)
    expect(data).not.toHaveProperty('note')
    expect(await brokenRules(db.owner, at, MODELS)).toEqual([])
  })

  it('refuses a value that does not fit, keeps it as a text, and one that nobody uploads', async () => {
    const run = await up.open(checker)
    const [a, b, c] = [fresh(1, {}), fresh(2, { outcome: 'pink' }), fresh(3, { counted: 3 })]
    const reply = replyOf(
      await up.send(checker, run, 1, [{ ...a, texts: { outcome: 'OK?' } }, b, c]),
    )
    expect(reply.written.map(({ id }) => id)).toEqual([a.id])
    expect(reply.refused.map(({ row: line, fields }) => [line, fields[0]?.code])).toEqual([
      [2, 'unknown_option'],
      [3, 'field_read_only'],
    ])
    expect(await crate(a.id)).toEqual({ crate_no: 'C-1', $text: { outcome: 'OK?' } })
  })

  it('is marked where its day is still to come, as the field it is gathered from', () => {
    const rules = MODELS.doubts.get('crate') ?? []
    expect(rules.flatMap(({ rule, paths }) => paths.map((path) => [rule, path]))).toEqual([
      ['$ahead', 'checked_on'],
    ])
  })

  it('by whoever is not named by `editable_by` writes none', async () => {
    const run = await up.open(loader)
    const reply = replyOf(await up.send(loader, run, 1, [fresh(1, { outcome: 'red' })]))
    expect(reply.refused).toMatchObject([
      { fields: [{ path: 'outcome', code: 'field_read_only' }] },
    ])
  })
})

describe('every other way is closed', () => {
  const VALUES: readonly (readonly [string, JsonObject])[] = [
    ['outcome', { outcome: 'blue' }],
    ['checked_no', { checked_no: 'X' }],
    ['checked_on', { checked_on: null }],
    ['looks.outcome', { looks: { left: { outcome: 'red' } } }],
  ]
  it.each(VALUES)('a cell: %s', async (_path, changes) => {
    const { id } = await loaded()
    const before = await crate(id)
    expect(JSON.stringify(await up.edit(checker, id, changes))).toContain(
      '"code":"field_read_only"',
    )
    expect(await crate(id)).toEqual(before)
  })

  it('a form and a write of many, as pasting is', async () => {
    const { id } = await loaded()
    const wrote = await db.write(at, checker, (tx, writer) =>
      writeRecords(tx, writer, {
        ...{ requestId: randomUUID(), person: checker.userId },
        rows: [
          row('crate', { crate_no: 'C-8', outcome: 'red' }),
          { op: 'update', type: 'crate', id, version: 1, changes: { outcome: 'blue', note: 'n' } },
          // nor can a request say of itself that it is an upload, or send a text
          ...[row('crate', { crate_no: 'C-9', $text: { outcome: 'x' } })],
        ],
      }),
    )
    const said = JSON.stringify(problemsOf(wrote))
    expect(said.match(/"path":"outcome","code":"field_read_only"/gu)).toHaveLength(2)
    expect(await up.crates()).toHaveLength(1)
  })

  it('a rule, what comes along into a new row, a window and a step, and a field added to the group', async () => {
    const rules = [...(MODELS.fills.get('crate') ?? [])]
    expect(JSON.stringify(rules)).not.toContain('outcome')
    const access = await accessOf(checker)
    const told = viewDefinition(access, 'crates', { models: MODELS })?.view
    expect(
      told?.columns.filter(({ write }) => write !== undefined).map(({ path }) => path),
    ).toEqual(['crate_no', 'left.remark', 'right.remark'])
    expect(JSON.stringify(told?.create ?? {})).not.toContain('outcome')
    expect(JSON.stringify(formDefinition(access, MODELS, 'crate'))).not.toMatch(
      /"path":"outcome"[^}]*"write"/u,
    )
    expect(isGroupOpen(DEFINITION, 'crate', 'looks')).toBe(false)
  })
})

const accessOf = (who: Writer): Promise<Access> =>
  db.write(at, who, (_tx, { access }) => Promise.resolve(access))

describe('they are read as any other', () => {
  it('in the record, a filter, the order, and what a column says', async () => {
    const { id } = await loaded()
    const other = await loaded(checker, { crate_no: 'C-2', outcome: 'blue' })
    await db.write(at, checker, async (tx, writer) => {
      const grant = writer.access.record('crate', 'read')
      if (grant === null) throw new Error('no grant')
      const read = await readRecord(tx, writer, grant, id)
      expect(read?.values).toMatchObject(LOADED)
      const ids = async (filter: object | null, path = 'crate_no'): Promise<readonly string[]> => {
        const page = await listRecords(
          tx,
          writer,
          { read: grant },
          {
            ...{ filter, columns: [], sort: [{ field: path }], offset: 0, limit: 10 },
          },
        )
        if (!page.ok) throw new Error(page.code)
        return page.rows.map((one) => one.id)
      }
      expect(await ids({ field: 'outcome', is: 'red' })).toEqual([id])
      expect(await ids({ field: 'checked_on', is: null })).toEqual([other.id])
      expect(await ids({ field: 'left.depth', gt: 1 })).toEqual([id])
      expect(await ids(null, 'outcome')).toHaveLength(2)
    })
    const { columns = [] } =
      viewDefinition(await accessOf(checker), 'crates', { models: MODELS })?.view ?? {}
    const outcome = columns.find(({ path }) => path === 'outcome')
    expect(outcome).toMatchObject({ later: 'uploads', filter: true, load: { field: 'outcome' } })
    expect(columns.find(({ path }) => path === 'left.outcome')).toMatchObject({
      load: { field: 'looks.outcome', item: 'left' },
    })
    expect(columns.find(({ path }) => path === 'counted')).toMatchObject({ later: 'computed' })
    expect(columns.find(({ path }) => path === 'counted')).not.toHaveProperty('filter')
    // who uploads and may not fill it in may ask for it, of a record that is there (decision 0034 §7)
    const columnOf = async (who: Writer, name: string): Promise<object | undefined> =>
      viewDefinition(await accessOf(who), 'crates', { models: MODELS })?.view.columns.find(
        ({ path }) => path === name,
      )
    for (const name of ['outcome', 'left.outcome'])
      expect(await columnOf(loader, name)).toMatchObject({ load: { only: 'update' } })
    // who changes records and uploads none is offered no such column, nor is who does not see it told of one
    const clerk = await db.person(at, ['clerk'])
    for (const name of ['outcome', 'left.outcome']) {
      expect(await columnOf(clerk, name)).toMatchObject({ later: 'uploads' })
      expect(await columnOf(clerk, name)).not.toHaveProperty('load')
    }
    expect(await columnOf(await db.person(at, ['blind']), 'outcome')).toBeUndefined()
  })

  it('and are closed to whoever does not see them, as no field at all', async () => {
    const { id } = await loaded()
    const blind = await db.person(at, ['blind'])
    await db.write(at, blind, async (tx, writer) => {
      const grant = writer.access.record('crate', 'read')
      if (grant === null) throw new Error('no grant')
      expect(JSON.stringify(await readRecord(tx, writer, grant, id))).not.toContain('outcome')
      expect(JSON.stringify(await readHistory(tx, writer, grant, id, { limit: 20 }))).not.toMatch(
        /outcome/u,
      )
    })
    expect(JSON.stringify(await up.edit(blind, id, { outcome: 'red' }))).toContain('unknown_field')
  })

  it('and are counted where an option or a column is asked for', async () => {
    await loaded()
    await db.write(at, checker, async (tx) => {
      const fields = optionFields(DEFINITION, 'colours').filter(({ type }) => type === 'crate')
      expect(fields).toHaveLength(2)
      expect(await optionCounts(tx, at.projectId, fields, ['red', 'blue', 'old'])).toEqual([
        1, 1, 0,
      ])
      const one = { field: 'outcome', type: 'rollup' }
      expect(await filledCount(tx, at.projectId, 'crate', { ...one, isLoaded: true })).toBe(1)
      expect(await filledCount(tx, at.projectId, 'crate', one)).toBeNull()
    })
  })
})

describe('the same file again', () => {
  it('says the same, and another value is offered to whoever may upload it', async () => {
    await loaded()
    const same = JSON.stringify(
      await compared(checker, { crate_no: 'C-1', outcome: 'red', 'left.depth': 1.5 }),
    )
    expect(same).toContain('"same"')
    const cells = { crate_no: 'C-1', outcome: 'blue' }
    expect(JSON.stringify(await compared(checker, cells))).toMatch(
      /"path":"outcome","now":\{"value":"red"\}/u,
    )
    expect(JSON.stringify(await compared(loader, cells))).toMatch(/"locked":\["outcome"\]/u)
  })
})

describe('taking it back', () => {
  it('goes by the roles that may upload it', async () => {
    const { id } = await loaded(checker, { note: 'n' })
    const run = await up.open(checker)
    await up.send(checker, run, 1, [next(id, 1, { outcome: 'red' })], { last: true })
    expect(await up.undo(loader, run, 1)).toMatchObject({ outcome: 'forbidden' })
    expect(await crate(id)).toHaveProperty('outcome', 'red')
    expect(await up.undo(checker, run, 1)).toMatchObject({ outcome: 'undone' })
    expect(await crate(id)).toEqual({ crate_no: 'C-1', note: 'n' })
  })
})
