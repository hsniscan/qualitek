/** The mappings that are kept (decision 0034 §6, X29): whose they are, and what a person is not told of in one. */
import { randomUUID } from 'node:crypto'
import type { JsonValue } from '@qualitek/definition'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { MAPPING_LIMITS, openRun, readMappings, saveMapping } from '../../src/index.ts'
import type { MappingDocument, MappingRequest, MappingSaved, MappingView } from '../../src/index.ts'
import { openImportDatabase } from './import-world.ts'
import { opening, row, writtenOf } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let at: WriteProject
let all: Writer
/** Imports for every company and never sees `packed`. */
let blind: Writer
/** Imports for every company and sees no box. */
let boxless: Writer
let near: Writer
let other: Writer

beforeAll(async () => {
  db = await openImportDatabase()
})
afterAll(async () => {
  await db.close()
})
beforeEach(async () => {
  at = await db.project()
  all = await db.person(at, ['loader'])
  blind = await db.person(at, ['blind_loader'])
  boxless = await db.person(at, ['half_import'])
  near = await db.person(at, ['near_loader'])
  other = await db.person(at, ['near_loader'], at.them)
})

type Column = MappingDocument['columns'][number]
const column = (name: string, path: string | null): Column => ({
  ...{ group: '', name, nth: 1, left: null, left_gap: null, right: null, right_gap: null },
  ...{ path, place: null, origin: 'person' },
})
const value = (path: string, text: string, to: JsonValue): MappingDocument['values'][number] => ({
  ...{ path, text, to, origin: 'person' },
})
const documentOf = (more: Partial<MappingDocument> = {}): MappingDocument => ({
  ...{ form: 1, header_rows: 1, columns: [], values: [], answers: [], fixes: [] },
  ...more,
})
const save = (
  who: Writer,
  id: string,
  document: MappingDocument,
  more: Partial<MappingRequest> = {},
  type = 'crate',
): Promise<MappingSaved> =>
  db.write(at, who, (tx, writer) =>
    saveMapping(
      tx,
      writer,
      { type, id },
      {
        ...{ person: who.userId, name: 'list.xlsx', sheetName: 'Log', headerHash: 'a'.repeat(64) },
        ...{ version: null, document, ...more },
      },
    ),
  )
const savedOf = (saved: MappingSaved): MappingView => {
  if (saved.outcome !== 'saved') throw new Error(saved.outcome)
  return saved.mapping
}
const list = async (who: Writer, type = 'crate'): Promise<readonly MappingView[]> => {
  const read = await db.write(at, who, (tx, writer) => readMappings(tx, writer, type))
  if (!read.ok) throw new Error(read.code)
  return read.mappings
}
const seenBy = async (who: Writer): Promise<MappingDocument | undefined> =>
  (await list(who))[0]?.document
const rowsOf = async (id: string): Promise<{ version: number; document: MappingDocument }[]> =>
  (await db.owner.query('select version, document from import_mapping where id = $1', [id]))
    .rows as { version: number; document: MappingDocument }[]

const simple = documentOf({ columns: [column('Number', 'crate_no')] })

it('is kept for the side of who saves it, and nobody else learns that it is there', async () => {
  const [shared, ours] = [randomUUID(), randomUUID()]
  expect(savedOf(await save(all, shared, simple))).toMatchObject({ version: 1, document: simple })
  expect(savedOf(await save(near, ours, simple))).toMatchObject({ id: ours, version: 1 })
  expect((await list(all)).map(({ id }) => id)).toEqual([shared])
  expect((await list(near)).map(({ id }) => id)).toEqual([ours])
  expect(await list(other)).toEqual([])

  const no = { outcome: 'not_found' }
  for (const [who, id] of [
    [other, ours],
    [other, shared],
    [near, shared],
    [all, ours],
  ] as const)
    for (const version of [null, 1, 7]) expect(await save(who, id, simple, { version })).toEqual(no)
  // as of one that never was
  expect(await save(other, randomUUID(), simple, { version: 1 })).toEqual(no)
  expect((await rowsOf(ours))[0]?.version).toBe(1)
})

it('is named by an upload only of the same side', async () => {
  const [shared, ours] = [randomUUID(), randomUUID()]
  await save(all, shared, simple)
  await save(near, ours, simple)
  const named = (who: Writer, mappingId: string): Promise<string> =>
    db.write(at, who, async (tx, writer) => {
      const run = await openRun(tx, writer, randomUUID(), {
        ...{ person: who.userId, type: 'crate', importId: 'crates', mappingId },
        ...{ fileName: 'list.xlsx', fileHash: 'a'.repeat(64), fileRows: 1 },
      })
      return run.outcome
    })
  expect(await named(near, ours)).toBe('opened')
  expect(await named(all, shared)).toBe('opened')
  for (const [who, id] of [
    [near, shared],
    [near, randomUUID()],
    [other, ours],
    [all, ours],
  ] as const)
    expect(await named(who, id)).toBe('unknown_mapping')
})

it('of another project or type is not there, and cannot be opened again', async () => {
  const id = randomUUID()
  await save(all, id, simple)
  expect(await save(all, id, simple, { version: 1 }, 'box')).toEqual({ outcome: 'forbidden' })
  at = await db.project()
  const stranger = await db.person(at, ['loader'])
  expect(await list(stranger)).toEqual([])
  for (const version of [null, 1])
    expect(await save(stranger, id, simple, { version })).toEqual({ outcome: 'not_found' })
})

it('leaves out what is about a closed field, and keeps it when the person saves', async () => {
  const id = randomUUID()
  const whole = documentOf({
    columns: [column('Number', 'crate_no'), column('Packed', 'packed'), column('Note', 'note')],
    values: [value('packed', 'yesterday', '2026-01-01'), value('note', '-', null)],
    answers: [
      ...(['packed', 'note'] as const).map((path) => ({
        ...{ path, question: 'q', seen: 's', answer: 'a', origin: 'person' as const },
      })),
    ],
    fixes: [
      { moves: [{ from: 'note', to: 'packed' }], choices: null, answer: 'move', origin: 'person' },
      { moves: [], choices: ['note', 'packed'], answer: 'leave', origin: 'person' },
      { moves: [], choices: ['note', 'words'], answer: 'words', origin: 'person' },
    ],
  })
  await save(all, id, whole)
  const told = await seenBy(blind)
  expect(JSON.stringify(told)).not.toMatch(/packed|yesterday/iu)
  expect(told).toEqual({
    ...whole,
    columns: [whole.columns[0], whole.columns[2]],
    values: [whole.values[1]],
    answers: [whole.answers[1]],
    fixes: [whole.fixes[2]],
  })

  const mine = documentOf({ columns: [column('Number', 'crate_no'), column('Note', 'words')] })
  const saved = savedOf(await save(blind, id, mine, { version: 1 }))
  expect(saved).toMatchObject({ version: 2, document: mine })
  expect(await seenBy(all)).toEqual({
    ...mine,
    columns: [...mine.columns, whole.columns[1]],
    values: [whole.values[0]],
    answers: [whole.answers[0]],
    fixes: whole.fixes.slice(0, 2),
  })
})

it('says the same of a closed field and of one that never was, and keeps neither from who sees less', async () => {
  const id = randomUUID()
  const asked = (path: string): MappingDocument =>
    documentOf({ columns: [column('A', path)], values: [value(path, 't', 'x')] })
  const closed = savedOf(await save(blind, id, asked('packed')))
  const unknown = savedOf(await save(blind, randomUUID(), asked('no_such')))
  expect(closed.document).toEqual(documentOf())
  expect(unknown.document).toEqual(closed.document)
  expect((await rowsOf(id))[0]?.document).toEqual(documentOf())
})

it('tells the column of a field that is gone to who sees all of the type, and its values to nobody', async () => {
  const id = randomUUID()
  await save(all, id, simple)
  const gone = documentOf({
    columns: [column('Number', 'crate_no'), column('Old', 'taken_away')],
    values: [value('taken_away', 'secret', 'x')],
  })
  await db.owner.query('update import_mapping set document = $2 where id = $1', [id, gone])
  expect(await seenBy(all)).toEqual({ ...gone, values: [] })
  expect(await seenBy(blind)).toEqual({ ...gone, values: [], columns: [gone.columns[0]] })
  // through a link it is a field of another type
  const linked = documentOf({ columns: [column('Far', 'shelf.no_such')] })
  expect(savedOf(await save(all, randomUUID(), linked)).document.columns).toEqual([])
})

it('asks again where two people who see different things answered the same', async () => {
  const id = randomUUID()
  const first = documentOf({ columns: [column('A', 'packed'), column('B', 'packed')] })
  await save(all, id, first)
  const mine = documentOf({ columns: [column('A', null), column('B', 'note')] })
  expect(savedOf(await save(blind, id, mine, { version: 1 })).document).toEqual(mine)
  // "goes nowhere" gives way to a place; of two places neither is told
  expect((await seenBy(all))?.columns).toEqual([column('A', 'packed')])
  const settled = documentOf({ columns: [column('A', null), column('B', 'note')] })
  await save(all, id, settled, { version: 2 })
  expect((await rowsOf(id))[0]?.document).toEqual(settled)
})

it('leaves out an answer that names a record or a company the person is not told of', async () => {
  const box = row('box', { box_no: 'B-1' })
  const id = randomUUID()
  const made = await db.write(at, all, opening([box]))
  writtenOf(made)
  const answer = { path: 'shelf', question: 'which', seen: 's', answer: box.id, origin: 'person' }
  const whole = documentOf({
    values: [value('shelf', 'one', box.id), value('note', '-', 'x'), value('owner', 'A', at.us)],
    answers: [answer as MappingDocument['answers'][number]],
  })
  expect(savedOf(await save(all, id, whole)).document).toEqual(whole)
  const told = documentOf({ values: whole.values.slice(1) })
  expect(await seenBy(boxless)).toEqual(told)
  await save(boxless, id, told, { version: 1 })
  expect((await seenBy(all))?.values).toContainEqual(whole.values[0])
  expect((await seenBy(all))?.answers).toEqual(whole.answers)

  // of the own company, and of the other one that is there or not
  const companies = [at.us, at.them, randomUUID()]
  const asked = documentOf({
    values: companies.map((to, i) => value('owner', String(i), to)),
  })
  const seen = savedOf(await save(near, randomUUID(), asked)).document.values
  expect(seen).toEqual([value('owner', '0', at.us)])
})

it('leaves out an answer that was given among records or companies the person is not told of', async () => {
  const [ours, theirs] = [row('box', { box_no: 'B-1' }), row('box', { box_no: 'B-2' })]
  writtenOf(await db.write(at, all, opening([ours, theirs])))
  const id = randomUUID()
  const answer = (seen: string, to: string): MappingDocument['answers'][number] => ({
    ...{ path: 'note', question: 'which', seen, answer: to, origin: 'person' },
  })
  const seen = (of: string, ...ids: string[]): string => JSON.stringify(['one', of, ids])
  const whole = documentOf({
    answers: [
      answer(seen(at.us, ours.id.toUpperCase(), theirs.id), 'x'),
      answer(seen(at.us), 'y'),
      answer(seen(at.them), 'z'),
      answer(seen('', randomUUID()), 'gone'),
      answer('2026', 'day'),
    ],
  })
  await save(all, id, whole)
  // one that is not there is nobody's to see, and is not kept
  const [first, second, third, , last] = whole.answers
  expect((await seenBy(all))?.answers).toEqual([first, second, third, last])
  expect((await seenBy(boxless))?.answers).toEqual([second, third, last])
  await save(boxless, id, documentOf(), { version: 1 })
  expect((await rowsOf(id))[0]?.document.answers).toEqual([first])

  const own = randomUUID()
  await save(near, own, documentOf())
  await db.owner.query('update import_mapping set document = $2 where id = $1', [own, whole])
  expect((await seenBy(near))?.answers.map((one) => one.answer)).not.toContain('z')
  expect((await seenBy(near))?.answers).toContainEqual(second)
})

it('of who imports for all by one role and for their own by another is that of all, by what the first shows', async () => {
  const both = await db.person(at, ['blind_loader', 'near_loader'])
  const id = randomUUID()
  await save(all, id, documentOf({ columns: [column('P', 'packed'), column('N', 'note')] }))
  await save(near, randomUUID(), simple)
  expect((await list(both)).map((one) => one.id)).toEqual([id])
  expect(await seenBy(both)).toEqual(documentOf({ columns: [column('N', 'note')] }))
})

it('is one row for a request that comes again, and refuses what was read too long ago', async () => {
  const id = randomUUID()
  const first = await save(all, id, simple)
  expect(await save(all, id, simple)).toEqual(first)
  const next = documentOf({ columns: [column('Number', 'note')] })
  expect(await save(all, id, next)).toEqual({ outcome: 'version_conflict' })
  const second = await save(all, id, next, { version: 1 })
  expect(savedOf(second)).toMatchObject({ version: 2, document: next })
  expect(await save(all, id, next, { version: 1 })).toEqual(second)
  expect(await save(all, id, simple, { version: 1 })).toEqual({ outcome: 'version_conflict' })
  // used again as it is: the same version, used later
  const again = savedOf(await save(all, id, next, { version: 2 }))
  expect(again.version).toBe(2)
  expect(Date.parse(again.usedAt)).toBeGreaterThanOrEqual(Date.parse(savedOf(second).usedAt))
  expect(await rowsOf(id)).toHaveLength(1)
  const { rows } = await db.owner.query('select 1 from operation where project_id = $1', [
    at.projectId,
  ])
  expect(rows).toEqual([])
})

it('is written once by two who save at the same time', async () => {
  const id = randomUUID()
  await save(all, id, simple)
  const asked = ['note', 'words'].map((path) => documentOf({ columns: [column('N', path)] }))
  const done = await Promise.all(asked.map((one) => save(all, id, one, { version: 1 })))
  expect(done.map(({ outcome }) => outcome).toSorted()).toEqual(['saved', 'version_conflict'])
})

it('lists the fifty that were used last, without those that were deleted', async () => {
  const ids = Array.from({ length: MAPPING_LIMITS.listed + 2 }, () => randomUUID())
  for (const id of ids) await save(all, id, simple)
  await save(all, ids[0] ?? '', simple, { version: 1 })
  await db.owner.query(
    'update import_mapping set deleted_at = now(), deleted_by = $2 where id = $1',
    [ids.at(-1), all.userId],
  )
  const told = (await list(all)).map(({ id }) => id)
  expect(told).toEqual([ids[0], ...ids.slice(2, -1).toReversed()])
  expect(told).toHaveLength(MAPPING_LIMITS.listed)
  expect(await save(all, ids.at(-1) ?? '', simple, { version: 1 })).toEqual({
    outcome: 'not_found',
  })
})

it('has a limit, also with what the person is not told of', async () => {
  const id = randomUUID()
  const long = (path: string, length: number): MappingDocument =>
    documentOf({ values: [value(path, 'x'.repeat(length), null)] })
  expect(await save(all, id, long('note', MAPPING_LIMITS.bytes))).toEqual({ outcome: 'too_large' })
  await save(all, id, long('packed', MAPPING_LIMITS.bytes - 1000))
  expect(savedOf(await save(blind, id, long('note', 1000), { version: 1 })).version).toBe(2)
  await db.owner.query('update import_mapping set document = $2 where id = $1', [
    id,
    long('packed', MAPPING_LIMITS.storedBytes - 1000),
  ])
  expect(await save(blind, id, long('note', 2000), { version: 2 })).toEqual({
    outcome: 'too_large',
  })
})

it('is for nobody without the right to import, nor sent by another person', async () => {
  const writer = await db.person(at, ['half_write'])
  expect(await save(writer, randomUUID(), simple)).toEqual({ outcome: 'forbidden' })
  await expect(list(writer)).rejects.toThrow('forbidden')
  expect(await save(all, randomUUID(), simple, { person: near.userId })).toEqual({
    outcome: 'person_changed',
  })
})
