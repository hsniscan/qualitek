// A table is taken out, both it and the file are changed, and the file comes back (decision 0035, E5 and E6). What may be
// written without a word is worked out by hand from what stood in the records after every step, never from the history.
// Longer: OWN_WORLDS=40.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { CompareAnswer, CompareRequest, RequestRow } from '../../src/index.ts'
import { COMPARE_DEFINITION, compared } from './compare-world.ts'
import type { Desk } from './compare-world.ts'
import { lastSeqs, openMark } from './own-world.ts'
import { changed, erased, opening, openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

const WORLDS = Number(process.env['OWN_WORLDS'] ?? 6)
let db: WriteDatabase
beforeAll(async () => {
  db = await openWriteDatabase(COMPARE_DEFINITION)
})
afterAll(() => db.close())

/** Path -> id of a record, or a value; a link by its id, never by its name. */
type Places = Readonly<Record<string, string | number>>
interface Thing {
  readonly type: string
  readonly version: number
  readonly name: string
  readonly places: Places
}
type Things = ReadonlyMap<string, Thing>
const LINKS = ['sheet', 'piece', 'paper', 'seals[0]', 'seals[1]']
const NAME: Record<string, string> = {
  ...{ sheet: 'sheet_no', piece: 'piece_no', paper: 'paper_no', seal: 'seal_no' },
  joint: 'joint_no',
}
const typeAt = (path: string): string => (path.startsWith('seals') ? 'seal' : path)

/** Everything that is there. */
async function look({ at }: Desk): Promise<Things> {
  const { rows } = await db.owner.query<{
    id: string
    type: string
    version: number
    data: Record<string, string | number>
    links: { field: string; to: string; position: number }[]
  }>(
    `select r.id, r.type, r.version, r.data,
            coalesce((select jsonb_agg(jsonb_build_object('field', l.field, 'to', l.to_id, 'position', l."position"))
                        from record_link l where l.from_id = r.id and l.deleted_at is null), '[]') as links
       from record r where r.project_id = $1 and r.deleted_at is null`,
    [at.projectId],
  )
  return new Map(
    rows.map(({ id, type, version, data, links }) => {
      const pointed = links.map(({ field, to, position }) => [
        field === 'seals' ? `seals[${String(position)}]` : field,
        to,
      ])
      const own = ['joint_no', 'kind', 'size'].flatMap((name) => {
        const value = data[name]
        return value === undefined ? [] : [[name, value]]
      })
      const places = Object.fromEntries([...pointed, ...own]) as Places
      return [id, { type, version, places, name: String(data[NAME[type] ?? '']) }]
    }),
  )
}

/** As little as it takes: the same numbers every time. */
const chance = (seed: number): ((n: number) => number) => {
  let state = seed * 7919 + 13
  return (n) => {
    state = (state * 48_271) % 2_147_483_647
    return state % n
  }
}
const linkOf = (path: string, id: string | null): object =>
  path.startsWith('seals')
    ? { seals: { set: [{ slot: Number(path[6]), id }] } }
    : { [path]: id === null ? null : { id } }

/** One after the other; what is refused did not happen. */
async function write({ at, who }: Desk, request: RequestRow): Promise<boolean> {
  const wrote = await db.write(at, who, opening([request]))
  return 'refused' in wrote && wrote.refused.length === 0
}

interface FileLine {
  readonly mark: string
  /** What stood there when the file was taken out, by the ids. */
  readonly then: Places
  readonly of: string
  readonly cells: Map<string, string | number>
  readonly touched: Set<string>
}

async function world(seed: number): Promise<Record<string, number>> {
  const at = await db.project()
  const desk: Desk = { db, at, who: await db.person(at, ['loader']) }
  const pick = chance(seed)
  const one = <T>(all: readonly T[]): T => all[pick(all.length)] as T
  const ids = (type: string, now: Things): string[] =>
    [...now].filter(([, thing]) => thing.type === type).map(([id]) => id)
  for (let n = 1; n <= 3; n += 1) {
    await write(desk, row('sheet', { sheet_no: `S-${String(n)}` }))
    await write(desk, row('paper', { paper_no: `WP-${String(n)}`, owner: at.us }))
    await write(desk, row('seal', { seal_no: `K-${String(n)}`, owner: at.us }))
  }
  const first = await look(desk)
  for (const sheet of ids('sheet', first))
    for (const no of ['P-1', 'P-2'])
      await write(desk, row('piece', { sheet: { id: sheet }, piece_no: no }))
  const ground = await look(desk)
  for (let n = 1; n <= 9; n += 1) {
    const piece = one(ids('piece', ground))
    const seals = pick(3) === 0 ? {} : linkOf('seals[0]', one(ids('seal', ground)))
    await write(
      desk,
      row('joint', {
        ...{ sheet: { id: ground.get(piece)?.places['sheet'] }, piece: { id: piece } },
        ...{ joint_no: `W${String(n)}`, kind: one(['red', 'blue']), size: n, ...seals },
        ...(pick(3) === 0 ? {} : { paper: { id: one(ids('paper', ground)) } }),
      }),
    )
  }

  // the file
  const out = await look(desk)
  const seqs = await lastSeqs(db, ids('joint', out))
  const textAt = (path: string, value: string | number): string | number =>
    LINKS.includes(path) ? (out.get(String(value))?.name ?? '') : value
  const file = ids('joint', out).map((id): FileLine => {
    const then = out.get(id)?.places ?? {}
    return {
      ...{ of: id, then, mark: `${id}:${seqs.get(id) ?? ''}`, touched: new Set() },
      cells: new Map(Object.entries(then).map(([path, value]) => [path, textAt(path, value)])),
    }
  })

  // the program
  const since = new Map<string, Set<string>>()
  let now = out
  for (let step = 0; step < 14; step += 1) {
    const joint = one(ids('joint', now))
    const version = now.get(joint)?.version ?? 0
    const edit = (changes: object): RequestRow => changed('joint', joint, version, changes)
    const renamed = one(['sheet', 'paper', 'seal', 'piece', 'joint'])
    const [a, b] = [one(ids(renamed, now)), one(ids(renamed, now))]
    const rename = async (id: string, name: string): Promise<void> => {
      const thing = (await look(desk)).get(id)
      await write(desk, changed(renamed, id, thing?.version ?? 0, { [NAME[renamed] ?? '']: name }))
    }
    switch (pick(7)) {
      case 0:
        await write(desk, edit({ size: 20 + pick(3) }))
        break
      case 1:
        await write(desk, edit(linkOf('paper', one([...ids('paper', now), null]))))
        break
      case 2: {
        // from one place to the other
        const [here, there] = [now.get(joint)?.places['seals[0]'], pick(2)]
        if (typeof here === 'string')
          await write(
            desk,
            edit({
              seals: {
                set: [
                  { slot: 0, id: null },
                  { slot: 1, id: here },
                ],
              },
            }),
          )
        else await write(desk, edit(linkOf(`seals[${String(there)}]`, one(ids('seal', now)))))
        break
      }
      case 3:
        await write(desk, edit({ joint_no: `W${String(1 + pick(12))}` }))
        break
      case 4:
        if (pick(2) === 0) await write(desk, erased('joint', joint, version))
        break
      default: {
        // a name that is taken by another one
        const name = now.get(a)?.name ?? ''
        await rename(a, `${name}x`)
        if (a !== b) await rename(b, name)
      }
    }
    const next = await look(desk)
    for (const [id, { places }] of next) {
      const before = now.get(id)?.places ?? {}
      for (const path of new Set([...Object.keys(before), ...Object.keys(places)]))
        if (before[path] !== places[path]) {
          const known = since.get(id) ?? new Set<string>()
          since.set(id, known.add(path))
        }
    }
    now = next
  }

  // the person, in Excel
  for (let n = 0; n < 12; n += 1) {
    const line = one(file)
    const path = one(['size', 'size', 'kind', 'paper', 'paper', 'seals[0]', 'seals[1]', 'joint_no'])
    const isCopy = pick(4) === 0
    const into = isCopy
      ? { ...line, cells: new Map(line.cells), touched: new Set(line.touched) }
      : line
    const value = LINKS.includes(path)
      ? one(ids(typeAt(path), out).map((id) => out.get(id)?.name ?? ''))
      : path === 'size'
        ? 30 + pick(9)
        : path === 'kind'
          ? one(['red', 'blue'])
          : `W${String(1 + pick(14))}`
    if (isCopy) {
      into.cells.set('joint_no', `W${String(30 + n)}`)
      into.touched.add('joint_no')
      file.push(into)
    }
    if (into.cells.get(path) !== value) into.touched.add(path)
    into.cells.set(path, value)
  }

  const lines = file.filter(({ touched }) => touched.size > 0)
  const asked = (
    { cells, mark, touched }: FileLine,
    answer?: 'renumber' | 'new',
  ): CompareRequest['rows'][number] => ({
    ...{ row: 1, as: null },
    cells: Object.fromEntries(
      [...cells].map(([path, value]) => [
        path,
        LINKS.includes(path) ? { ref: String(value) } : { value },
      ]),
    ),
    own: { mark, touched: [...touched], ...(answer && { answer: { do: answer } }) },
  })
  const seen = { written: 0, moved: 0, lost: 0, changed: 0, opened: 0, renumbered: 0 }
  const answers = await compared(desk, [], { rows: lines.map((line) => asked(line)) }, { openMark })
  /** By what it is called today; of what is called the same nobody knows which. */
  const named = (path: string, text: string, on: string | number | undefined): string[] =>
    ids(typeAt(path), now).filter((id) => {
      const thing = now.get(id)
      return thing?.name === text && (path !== 'piece' || thing.places['sheet'] === on)
    })

  for (const [n, line] of lines.entries()) {
    const answer = answers[n]
    const mine = now.get(line.of)
    if (answer === undefined) throw new Error('no answer')
    const isThere = mine !== undefined
    expect(answer.lost === true).toBe(!isThere)
    if (!isThere) {
      seen.lost += 1
      if (answer.is === 'differs')
        for (const cell of answer.cells) expect(cell.changedSince).toBe(true)
      continue
    }
    if (answer.is === 'moved') {
      seen.moved += 1
      expect(line.touched.has('joint_no')).toBe(true)
      expect([answer.id, mine.places['joint_no'] === line.cells.get('joint_no')]).toEqual([
        line.of,
        false,
      ])
      continue
    }
    // another number is never taken for the record without asking
    if (line.touched.has('joint_no') && 'id' in answer)
      expect([answer.id, mine.places['joint_no']]).toEqual([line.of, line.cells.get('joint_no')])
    if (answer.is !== 'same' && answer.is !== 'differs') throw new Error(answer.is)
    expect(answer.id).toBe(line.of)
    const cells = answer.is === 'differs' ? answer.cells : []
    for (const { path, next, changedSince } of cells) {
      // nothing the person did not touch
      expect(line.touched.has(path)).toBe(true)
      expect([path, changedSince]).toEqual([path, since.get(line.of)?.has(path) === true])
      const value = line.cells.get(path)
      const meant = LINKS.includes(path) ? named(path, String(value), undefined) : [value]
      if (next !== null && 'value' in next) expect(meant).toContain(next.value)
      else expect(meant).toEqual([])
      if (changedSince) seen.changed += 1
    }
    // nothing that was touched is dropped without a word
    const told = new Set(
      [cells, answer.kept]
        .flat()
        .map(({ path }) => path)
        .concat(answer.many.map(({ path }) => path)),
    )
    for (const path of line.touched) {
      if (path === 'joint_no' || told.has(path)) continue
      const value = line.cells.get(path)
      const stands = mine.places[path]
      const isSame = LINKS.includes(path)
        ? now.get(String(stands))?.name === value
        : stands === value
      expect([path, isSame]).toEqual([path, true])
    }
  }

  // and what the person says to the questions
  const valuesOf = (line: FileLine, { links }: CompareAnswer): object => {
    const value = Object.fromEntries([...line.cells].filter(([path]) => !LINKS.includes(path)))
    const seals = [0, 1].flatMap((slot) => {
      const id = links[`seals[${String(slot)}]`]
      return id === undefined ? [] : [{ slot, id }]
    })
    const single = ['sheet', 'piece', 'paper'].flatMap((path) =>
      links[path] === undefined ? [] : [[path, { id: links[path] }]],
    )
    return {
      ...value,
      ...(Object.fromEntries(single) as object),
      ...(seals.length > 0 && { seals: { set: seals } }),
    }
  }
  for (const [n, line] of lines.entries()) {
    const answer = answers[n]
    if (answer?.is === 'moved' && (answer.canOpen || answer.canRenumber)) {
      const say = answer.canOpen && (pick(2) === 0 || !answer.canRenumber) ? 'new' : 'renumber'
      const [then] = await compared(desk, [], { rows: [asked(line, say)] }, { openMark })
      if (say === 'renumber') {
        // a line before may have taken the number
        if (then?.is !== 'differs') continue
        expect([then.id, then.cells.some(({ path }) => path === 'joint_no')]).toEqual([
          line.of,
          true,
        ])
        seen.renumbered += 1
        continue
      }
      if (then?.is !== 'new') continue
      const id = randomUUID()
      if (!(await write(desk, row('joint', valuesOf(line, then), id)))) continue
      const opened = (await look(desk)).get(id)?.places ?? {}
      for (const [path, value] of Object.entries(line.then)) {
        if (line.touched.has(path)) continue
        // the same as the one it is a copy of, or a name that stays a text
        if (opened[path] === undefined) expect(then.texts[path] ?? then.many).toBeDefined()
        else expect([path, opened[path]]).toEqual([path, value])
      }
      seen.opened += 1
      continue
    }
    if (answer?.is !== 'differs' || answer.lost === true) continue
    const cells = answer.cells.filter(({ changedSince }) => !changedSince)
    for (const { path, next } of cells) {
      if (next === null || !('value' in next)) continue
      const value = next.value as string
      const changes = LINKS.includes(path) ? linkOf(path, value) : { [path]: value }
      const before = await look(desk)
      const version = before.get(answer.id)?.version ?? 0
      if (!(await write(desk, changed('joint', answer.id, version, changes)))) continue
      seen.written += 1
      const after = await look(desk)
      for (const [id, { places }] of after) {
        const was = before.get(id)?.places ?? {}
        const other = Object.keys({ ...was, ...places }).filter((one) => was[one] !== places[one])
        expect(other.every((one) => id === line.of && one === path)).toBe(true)
      }
    }
  }
  return seen
}

it('writes nothing wrong without a word, and drops nothing that was touched', async () => {
  const all: Record<string, number> = {}
  for (let seed = 1; seed <= WORLDS; seed += 1)
    for (const [name, n] of Object.entries(await world(seed))) all[name] = (all[name] ?? 0) + n
  // the worlds hold what they are for
  for (const name of ['written', 'moved', 'lost', 'changed', 'opened', 'renumbered'])
    expect([name, (all[name] ?? 0) > 0]).toEqual([name, true])
}, 600_000)
