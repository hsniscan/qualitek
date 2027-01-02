// The same file that was taken out of the table comes back a second time (decision 0035 §5, 252).
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { CompareAnswer, ImportRow } from '../../src/index.ts'
import { change } from '../support.ts'
import { COMPARE_DEFINITION, compared, put, ref, val } from './compare-world.ts'
import type { Cells, Desk } from './compare-world.ts'
import { againOf, lastSeqs, openMark, sourceOf, undone, uploaded } from './own-world.ts'
import { changed, openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

const DEFINITION: JsonObject = change(COMPARE_DEFINITION, {
  at: ['record_types', 'joint', 'fields', 'papers'],
  set: { label: { tr: 'x', en: 'x' }, type: 'link', to: 'paper', many: true },
})
let db: WriteDatabase
let desk: Desk
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())

const NAMES = ['sheet', 'piece', 'paper', 'second', 'joint'] as const
const at = Object.fromEntries(NAMES.map((name) => [name, ''])) as Record<
  (typeof NAMES)[number],
  string
>
let mark = ''
/** As it was taken out. */
const FILE: Cells = {
  ...{ sheet: ref('S-1'), piece: ref('P-01'), joint_no: val('W14') },
  ...{ kind: val('red'), size: val(4), paper: ref('WP-1'), papers: ref('WP-1') },
}
const SOURCE = sourceOf('file')
beforeEach(async () => {
  const project = await db.project()
  desk = { db, at: project, who: await db.person(project, ['loader']) }
  for (const name of NAMES) at[name] = randomUUID()
  await put(
    desk,
    row('sheet', { sheet_no: 'S-1' }, at.sheet),
    row('paper', { paper_no: 'WP-1', owner: project.us }, at.paper),
    row('paper', { paper_no: 'WP-2', owner: project.us }, at.second),
  )
  await put(desk, row('piece', { sheet: { id: at.sheet }, piece_no: 'P-01' }, at.piece))
  await put(desk, row('joint', joint('W14'), at.joint))
  mark = `${at.joint}:${String((await lastSeqs(db, [at.joint])).get(at.joint))}`
})
const joint = (no: string, more: object = {}): JsonObject => ({
  ...{ sheet: { id: at.sheet }, piece: { id: at.piece }, joint_no: no, kind: 'red', size: 4 },
  ...{ paper: { id: at.paper }, papers: { add: [{ id: at.paper }] }, ...more },
})
const versionOf = async (id: string): Promise<number> => {
  const { rows } = await db.owner.query<{ version: number }>(
    'select version from record where id = $1',
    [id],
  )
  return rows[0]?.version ?? 0
}
const filled = async (changes: object, id = at.joint): Promise<ImportRow> => ({
  ...{ op: 'update', id, type: 'joint', row: 4, version: await versionOf(id) },
  changes: changes as JsonObject,
})
const by = async (changes: object, id = at.joint): Promise<void> => {
  await put(desk, changed('joint', id, await versionOf(id), changes))
}
/** The row as the page sends it: what differs from what was taken out, and what the file has changed since. */
const again = async (
  cells: Record<string, Cells[string] | undefined> = {},
  { source = SOURCE }: { readonly source?: string | null } = {},
): Promise<CompareAnswer> => {
  const all = { ...FILE, ...cells }
  const said = Object.fromEntries(
    Object.entries(all).flatMap(([path, cell]) => (cell === undefined ? [] : [[path, cell]])),
  )
  const paths = Object.keys(FILE)
  const touched = paths.filter((path) => JSON.stringify(all[path]) !== JSON.stringify(FILE[path]))
  const places = source === null ? [] : await againOf(desk, source, mark, paths)
  const back = places.filter((path) => !touched.includes(path))
  const own = {
    ...{ mark, touched: [...touched, ...back], again: back },
    empty: paths.filter((path) => all[path] === undefined),
  }
  const rows = [{ row: 4, as: null, cells: said, own }]
  const more = source === null ? {} : { fileSource: source }
  const [answer] = await compared(desk, [], { rows, ...more }, { openMark })
  if (answer === undefined) throw new Error('no answer')
  return answer
}
const cellsOf = (answer: CompareAnswer): object =>
  answer.is === 'differs'
    ? Object.fromEntries(
        answer.cells.map(({ path, now, next, changedSince, isAgain, sinceUnknown }) => [
          path,
          [
            now !== null && 'value' in now ? now.value : now,
            next !== null && 'value' in next ? next.value : next,
            isAgain === true
              ? 'again'
              : sinceUnknown === true
                ? 'unknown'
                : changedSince
                  ? 'changed'
                  : 'sure',
          ],
        ]),
      )
    : { is: answer.is }

describe('a cell the file itself has changed', () => {
  it('is shown, not sure, when the file has the value of before again', async () => {
    await uploaded(desk, SOURCE, [await filled({ size: 7 })])
    expect(cellsOf(await again())).toEqual({ size: [7, 4, 'again'] })
    // and says nothing where the program has that value by now
    await by({ size: 4 })
    expect(await again()).toMatchObject({ is: 'same' })
  })
  it('is sure when the person writes another value, and no conflict', async () => {
    await uploaded(desk, SOURCE, [await filled({ size: 7 })])
    expect(await again({ size: val(7) })).toMatchObject({ is: 'same' })
    expect(cellsOf(await again({ size: val(8) }))).toEqual({ size: [7, 8, 'sure'] })
    // without the file being known it is one, as before
    expect(cellsOf(await again({ size: val(8) }, { source: null }))).toEqual({
      size: [7, 8, 'changed'],
    })
    expect(cellsOf(await again({ size: val(8) }, { source: sourceOf('other') }))).toEqual({
      size: [7, 8, 'changed'],
    })
  })
  it('is a conflict when somebody has changed it after the file did', async () => {
    await uploaded(desk, SOURCE, [await filled({ size: 7 })])
    await by({ size: 9 })
    expect(cellsOf(await again({ size: val(8) }))).toEqual({ size: [9, 8, 'changed'] })
    expect(cellsOf(await again())).toEqual({ size: [9, 4, 'changed'] })
    // the next upload, once the person has said yes, is the file again
    await uploaded(desk, SOURCE, [await filled({ size: 8 })])
    expect(cellsOf(await again({ size: val(6) }))).toEqual({ size: [8, 6, 'sure'] })
  })
  it('is not one of an upload that is undone, and its undoing is nobody', async () => {
    const first = await uploaded(desk, SOURCE, [await filled({ size: 7 })])
    await undone(desk, first)
    expect(await againOf(desk, SOURCE, mark, ['size'])).toEqual([])
    expect(cellsOf(await again({ size: val(7) }))).toEqual({ size: [4, 7, 'sure'] })
    // what somebody had written before that upload is not hidden by it
    await by({ size: 5 })
    await undone(desk, await uploaded(desk, SOURCE, [await filled({ size: 7 })]))
    expect(cellsOf(await again({ size: val(7) }))).toEqual({ size: [5, 7, 'changed'] })
  })
  it('counts part by part while an upload is undone', async () => {
    const both = await uploaded(
      desk,
      SOURCE,
      [await filled({ kind: 'blue' })],
      [{ ...(await filled({ size: 7 })), version: (await versionOf(at.joint)) + 1 } as ImportRow],
    )
    await undone(desk, both, 2)
    expect(await againOf(desk, SOURCE, mark, ['kind', 'size'])).toEqual(['kind'])
    expect(cellsOf(await again({ size: val(7) }))).toEqual({
      ...{ kind: ['blue', 'red', 'again'], size: [4, 7, 'sure'] },
    })
  })
  it('tells a link, and one that an upload only added to a list', async () => {
    await uploaded(desk, SOURCE, [
      await filled({ paper: { id: at.second }, papers: { add: [{ id: at.second }] } }),
    ])
    const answer = await again()
    expect(cellsOf(answer)).toEqual({ paper: [at.second, at.paper, 'again'] })
    expect(answer.takenOut).toEqual([
      { path: 'papers', links: [{ id: at.second, key: expect.any(String) as string }] },
    ])
  })
})

describe('the number', () => {
  it('is not asked about again once the file has given it', async () => {
    await uploaded(desk, SOURCE, [await filled({ joint_no: 'W15' })])
    expect(await again({ joint_no: val('W15') })).toMatchObject({ is: 'same', id: at.joint })
  })
  it('is one more difference when the file has the old one again', async () => {
    await uploaded(desk, SOURCE, [await filled({ joint_no: 'W15' })])
    const answer = await again({ size: val(8) })
    expect(answer).toMatchObject({ id: at.joint })
    expect(cellsOf(answer)).toEqual({ joint_no: ['W15', 'W14', 'again'], size: [4, 8, 'sure'] })
    // somebody else has it by now: the rest is written all the same, and this is said
    await put(desk, row('joint', joint('W14')))
    const held = await again({ size: val(8) })
    expect(held).toMatchObject({ id: at.joint, kept: [{ path: 'joint_no', text: 'W14' }] })
    expect(cellsOf(held)).toEqual({ size: [4, 8, 'sure'] })
  })
})

describe('a copied row that was opened', () => {
  const copy = randomUUID
  const open = (id: string, more: object = {}): ImportRow => ({
    ...{ op: 'create', id, type: 'joint', row: 5, values: joint('W08', more) },
  })
  it('is its own record the next time, with all of its cells', async () => {
    const id = copy()
    await uploaded(desk, SOURCE, [open(id, { size: 5 })])
    const cells = { joint_no: val('W08'), size: val(5) }
    expect(await again(cells)).toMatchObject({ is: 'same', id, fromFile: { stays: [] } })
    // a cell nobody touched since the file was taken out counts here too
    expect(cellsOf(await again({ joint_no: val('W08') }))).toEqual({ size: [5, 4, 'sure'] })
    await by({ kind: 'blue' }, id)
    expect(cellsOf(await again({ ...cells, size: val(6) }))).toEqual({
      ...{ kind: ['blue', 'red', 'changed'], size: [5, 6, 'sure'] },
    })
    // what it says nothing of any more stays, and is told
    expect(await again({ ...cells, size: undefined })).toMatchObject({
      ...{ id, fromFile: { stays: ['size'] } },
    })
  })
  it('is asked about as ever when somebody else has opened the holder, or the upload is undone', async () => {
    const cells = { joint_no: val('W08') }
    const first = await uploaded(desk, SOURCE, [open(copy())])
    expect(await again(cells, { source: null })).toMatchObject({ is: 'moved' })
    expect(await again(cells, { source: sourceOf('other') })).toMatchObject({ is: 'moved' })
    await undone(desk, first)
    expect(await again(cells)).toMatchObject({ is: 'moved', holders: [], canOpen: true })
    await put(desk, row('joint', joint('W08')))
    expect(await again(cells)).toMatchObject({ is: 'moved', canOpen: false })
  })
})

it('puts to the person what somebody has changed in a row the person had added', async () => {
  const id = randomUUID()
  const added: ImportRow = {
    ...{ op: 'create', id, type: 'joint', row: 9, values: joint('W50', { size: 5 }) },
  }
  await uploaded(desk, SOURCE, [added])
  const ask = async (size: number, more: object): Promise<object> => {
    const cells = { ...FILE, joint_no: val('W50'), size: val(size) }
    const [answer] = await compared(desk, [cells], more)
    return answer === undefined ? {} : cellsOf(answer)
  }
  expect(await ask(6, { fileSource: SOURCE })).toEqual({ size: [5, 6, 'sure'] })
  await by({ size: 7 }, id)
  expect(await ask(5, { fileSource: SOURCE })).toEqual({ size: [7, 5, 'changed'] })
  expect(await ask(5, {})).toEqual({ size: [7, 5, 'sure'] })
})

it('says nothing of a link the person is not told of', async () => {
  const theirPaper = randomUUID()
  await put(desk, row('paper', { paper_no: 'WP-9', owner: desk.at.them }, theirPaper))
  await uploaded(desk, SOURCE, [await filled({ paper: { id: theirPaper }, size: 7 })])
  await by({ paper: { id: at.paper } })
  expect(await againOf(desk, SOURCE, mark, ['paper'])).toEqual(['paper'])
  const helper = { ...desk, who: await db.person(desk.at, ['own_loader'], desk.at.us) }
  expect(await againOf(helper, SOURCE, mark, ['paper', 'size'])).toEqual(['size'])
})
