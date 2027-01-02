// A table is taken out and two people work on a copy of the one file each, which come back three times, while the program
// is worked on, the files are changed and changed back, and uploads are undone (decision 0035 §5, 252). Who wrote a place
// last is kept here by hand, step by step, and never read from the history. Longer: AGAIN_WORLDS=40.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { CompareAnswer, CompareRequest, ImportRow } from '../../src/index.ts'
import { COMPARE_DEFINITION, compared, put } from './compare-world.ts'
import type { Desk } from './compare-world.ts'
import { againOf, lastSeqs, openMark, sourceOf, undone, uploaded } from './own-world.ts'
import { changed, openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

const WORLDS = Number(process.env['AGAIN_WORLDS'] ?? 6)
let db: WriteDatabase
beforeAll(async () => {
  db = await openWriteDatabase(COMPARE_DEFINITION)
})
afterAll(() => db.close())

const PATHS = ['joint_no', 'size', 'kind', 'paper'] as const
type Path = (typeof PATHS)[number]
type Places = Record<Path, string | number>
interface Line {
  readonly of: string
  readonly mark: string
  readonly then: Places
  readonly cells: Places
  /** Of a copy. */
  readonly isCopy: boolean
}
interface Wrote {
  /** '' for somebody in the program. */
  readonly by: string
  readonly run: string
  readonly isUndone: boolean
}
const chance = (seed: number): ((n: number) => number) => {
  let state = seed * 7919 + 17
  return (n) => {
    state = (state * 48_271) % 2_147_483_647
    return state % n
  }
}

async function world(seed: number): Promise<Record<string, number>> {
  const at = await db.project()
  const desk: Desk = { db, at, who: await db.person(at, ['loader']) }
  const pick = chance(seed)
  const one = <T>(all: readonly T[]): T => all[pick(all.length)] as T
  const source = sourceOf(`f${String(seed)}`)
  const [sheet, piece] = [randomUUID(), randomUUID()]
  const papers = new Map([1, 2, 3].map((n) => [`WP-${String(n)}`, randomUUID()]))
  await put(
    desk,
    row('sheet', { sheet_no: 'S-1' }, sheet),
    ...[...papers].map(([paper_no, id]) => row('paper', { paper_no, owner: at.us }, id)),
  )
  await put(desk, row('piece', { sheet: { id: sheet }, piece_no: 'P-1' }, piece))
  const data = (places: Partial<Places>): JsonObject =>
    Object.fromEntries(
      Object.entries(places).map(([path, value]) => [
        path,
        path === 'paper' ? { id: papers.get(String(value)) ?? '' } : value,
      ]),
    )
  const any = (path: Path): string | number =>
    path === 'size' ? pick(5) : path === 'kind' ? one(['red', 'blue']) : one([...papers.keys()])
  const first = [1, 2, 3, 4, 5].map((n): [string, Places] => [
    randomUUID(),
    { joint_no: `W${String(n)}`, size: 4, kind: 'red', paper: 'WP-1' },
  ])
  const ground = { sheet: { id: sheet }, piece: { id: piece } }
  await put(desk, ...first.map(([id, all]) => row('joint', { ...ground, ...data(all) }, id)))

  const look = async (): Promise<Map<string, Places & { version: number }>> => {
    const { rows } = await db.owner.query<{ id: string; version: number; paper: string } & Places>(
      `select r.id, r.version, r.data->>'joint_no' as joint_no, (r.data->>'size')::int as size, r.data->>'kind' as kind,
              (select p.data->>'paper_no' from record_link l join record p on p.id = l.to_id
                where l.from_id = r.id and l.field = 'paper' and l.deleted_at is null) as paper
         from record r where r.project_id = $1 and r.type = 'joint' and r.deleted_at is null`,
      [at.projectId],
    )
    return new Map(rows.map(({ id, ...places }) => [id, places]))
  }
  const seqs = await lastSeqs(
    db,
    first.map(([id]) => id),
  )
  const copyOf = (): Line[] =>
    first.map(([of, then]) => ({
      ...{ of, then, mark: `${of}:${seqs.get(of) ?? ''}`, cells: { ...then }, isCopy: false },
    }))
  const people = [
    { desk, file: copyOf() },
    { desk: { ...desk, who: await db.person(at, ['loader']) }, file: copyOf() },
  ]
  /** Record and path -> who has written there, one after the other. */
  const writers = new Map<string, Wrote[]>()
  const wrote = (id: string, path: string): Wrote[] => {
    const found = writers.get(`${id} ${path}`) ?? []
    writers.set(`${id} ${path}`, found)
    return found
  }
  /** Record -> the person whose upload opened it. */
  const openedBy = new Map<string, string>()
  const seen = {
    ...{ sure: 0, again: 0, conflict: 0, copies: 0, undone: 0, renumbered: 0 },
    // what the other person has written, and a number the other person has given
    ...{ crossed: 0, held: 0, silent: 0 },
  }

  for (let round = 0; round < 3; round += 1) {
    // somebody in the program
    for (let n = 0; n < 4; n += 1) {
      const now = await look()
      const id = one([...now.keys()])
      const path = one(['size', 'kind', 'paper'] as const)
      const [value, there] = [any(path), now.get(id)]
      if (there === undefined || there[path] === value) continue
      await put(desk, changed('joint', id, there.version, data({ [path]: value })))
      wrote(id, path).push({ by: '', run: '', isUndone: false })
    }
    for (const { desk, file } of people) await turn(round, desk, file)
  }
  return seen

  async function turn(round: number, desk: Desk, file: Line[]): Promise<void> {
    const me = desk.who.userId
    const isMine = ({ by }: Wrote): boolean => by === me
    // an own upload that was undone is none; one of somebody else has still changed the place, twice
    const writtenAt = (id: string, path: string): readonly Wrote[] =>
      wrote(id, path).filter((one) => !isMine(one) || !one.isUndone)
    // the person, in Excel
    for (let n = 0; n < 6; n += 1) {
      const line = one(file)
      const path = one(['size', 'size', 'kind', 'paper'] as const)
      line.cells[path] = pick(3) === 0 ? line.then[path] : any(path)
    }
    if (pick(2) === 0) {
      const line = one(file.filter(({ isCopy }) => !isCopy))
      const no = `W${String(20 + round)}`
      file.push({ ...line, cells: { ...line.cells, joint_no: no }, isCopy: true })
    }
    if (pick(2) === 0) {
      const line = one(file.filter((one) => !file.some((o) => o.isCopy && o.of === one.of)))
      line.cells.joint_no =
        line.cells.joint_no === line.then.joint_no ? `W${String(10 + round)}` : line.then.joint_no
    }

    const now = await look()
    const asked: { line: Line; row: CompareRequest['rows'][number] }[] = []
    for (const line of file) {
      const touched = PATHS.filter((path) => line.cells[path] !== line.then[path])
      const found = await againOf(desk, source, line.mark, PATHS)
      const again = found.filter((path) => !touched.some((other) => other === path))
      // what the file wrote is known, by the count that is kept here
      const mine = PATHS.filter((path) => writtenAt(line.of, path).some(isMine))
      expect([...found].sort()).toEqual([...mine].sort())
      const cells = Object.fromEntries([
        ...[
          ['sheet', { ref: 'S-1' }],
          ['piece', { ref: 'P-1' }],
        ],
        ...PATHS.map((path) => [
          path,
          path === 'paper' ? { ref: String(line.cells.paper) } : { value: line.cells[path] },
        ]),
      ]) as CompareRequest['rows'][number]['cells']
      if (touched.length + again.length === 0) continue
      const own = { mark: line.mark, touched: [...touched, ...again], again }
      asked.push({ line, row: { row: asked.length + 1, as: null, cells, own } })
    }
    const ask = (rows: CompareRequest['rows']): Promise<readonly CompareAnswer[]> =>
      compared(desk, [], { rows, fileSource: source }, { openMark })
    const answers = asked.length === 0 ? [] : await ask(asked.map(({ row }) => row))
    const sent: ImportRow[] = []
    const marks: { id: string; path: string }[] = []
    const opened: string[] = []
    for (const [n, { line, row: request }] of asked.entries()) {
      let answer = answers[n]
      const holder = [...now].find(([, { joint_no }]) => joint_no === line.cells.joint_no)?.[0]
      if (answer?.is === 'moved') {
        // only a number the person wrote; one their own file has opened is never asked about again
        expect(line.cells.joint_no).not.toBe(line.then.joint_no)
        expect(holder === undefined || openedBy.get(holder) !== me).toBe(true)
        const own = { mark: line.mark, touched: [], ...request.own }
        const answered = { do: line.isCopy ? 'new' : 'renumber' } as const
        ;[answer] = await ask([{ ...request, own: { ...own, answer: answered } }])
        if (holder !== undefined) {
          // the other person has given it to another record: whatever is said, nothing is written there
          expect(answer?.is).toBe('moved')
          seen.held += 1
          continue
        }
        if (line.isCopy) {
          if (answer?.is !== 'new') continue
          const id = randomUUID()
          const values = { ...ground, ...data(line.cells) }
          sent.push({ op: 'create', id, type: 'joint', row: 4 + n, values })
          opened.push(id)
          seen.copies += 1
          continue
        }
        seen.renumbered += 1
      }
      if (answer === undefined || (answer.is !== 'same' && answer.is !== 'differs'))
        throw new Error(JSON.stringify(answer))
      const isOfCopy = line.isCopy && holder !== undefined
      expect(answer.id).toBe(isOfCopy ? holder : line.of)
      const id = answer.id
      const there = now.get(id)
      if (there === undefined) throw new Error('no record')
      const cells = new Map(
        (answer.is === 'differs' ? answer.cells : []).map((cell) => [cell.path, cell]),
      )
      const written: Partial<Places> = {}
      for (const path of PATHS) {
        const cell = cells.get(path)
        const who = writtenAt(id, path)
        const last = who.at(-1)
        const isFromFile = isOfCopy || who.some(isMine)
        const isAsItWas = line.cells[path] === line.then[path]
        if (there[path] === line.cells[path]) {
          expect(cell).toBeUndefined()
          continue
        }
        if (cell === undefined) {
          // nothing is dropped without a word: nobody has touched it, in the file or through it
          const isTold = answer.kept.some((one) => one.path === path)
          expect([path, isTold || (isAsItWas && !isFromFile)]).toEqual([path, true])
          continue
        }
        const isConflict = last !== undefined && !isMine(last)
        const isAgain = !isConflict && !isOfCopy && isAsItWas
        // nothing somebody else wrote is written over without a word
        expect([path, cell.changedSince, cell.isAgain === true]).toEqual([
          ...[path, isConflict || isAgain, isAgain],
        ])
        if (isConflict && !cell.changedSince) seen.silent += 1
        if (isConflict && last.by !== '') seen.crossed += 1
        if (isConflict) seen.conflict += 1
        else if (isAgain) seen.again += 1
        else seen.sure += 1
        if (!cell.changedSince || pick(3) === 0) {
          written[path] = line.cells[path]
          marks.push({ id, path })
        }
      }
      if (Object.keys(written).length > 0)
        sent.push({
          ...{ op: 'update', id, type: 'joint', row: 4 + n, version: there.version },
          changes: data(written),
        })
    }
    if (sent.length === 0) return
    const run = await uploaded(desk, source, sent)
    const mine = { by: me, run: run.runId, isUndone: false }
    for (const { id, path } of marks) wrote(id, path).push(mine)
    for (const id of opened) {
      openedBy.set(id, me)
      for (const path of PATHS) wrote(id, path).push(mine)
    }
    if (pick(3) === 0) {
      // the one that was undone is no upload of the file any more
      await undone(desk, run)
      seen.undone += 1
      for (const [place, who] of writers)
        writers.set(
          place,
          who.map((one) => (one.run === run.runId ? { ...one, isUndone: true } : one)),
        )
      for (const id of opened) openedBy.delete(id)
    }
  }
}

it('drops no change of the file and writes over nobody, however often the file comes back', async () => {
  const all: Record<string, number> = {}
  for (let seed = 1; seed <= WORLDS; seed += 1)
    for (const [name, n] of Object.entries(await world(seed))) all[name] = (all[name] ?? 0) + n
  const { silent, ...others } = all
  expect(silent).toBe(0)
  for (const [name, n] of Object.entries(others)) expect([name, n > 0]).toEqual([name, true])
}, 600_000)
