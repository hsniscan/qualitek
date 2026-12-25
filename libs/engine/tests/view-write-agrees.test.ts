// What a table says of a cell is what the checks of a write answer (decision 0024 §6): a cell that takes something has a
// joint on which the server takes it, and one that takes nothing has none. The rights are drawn at random; the checks
// are asked about every joint there can be, and know nothing of the table.
import { describe, expect, it } from 'vitest'
import {
  checkCreate,
  checkUpdate,
  checkWrite,
  clockAt,
  compileAccess,
  compileRecords,
  effectiveAccess,
  viewDefinition,
} from '../src/index.ts'
import type { Access, CellWrite, RecordParties } from '../src/index.ts'
import { random } from './db/random-world.ts'
import type { Random } from './db/random-world.ts'
import { ENTRY, JOINT, JOINT_VIEW, RECORDS } from './entry-fixture.ts'
import { change, person, role, THEM, US, writeTarget } from './support.ts'

const ROUNDS = 200
const NEW_ID = '00000000-0000-4000-8000-0000000000aa'
const OTHER_ID = '00000000-0000-4000-8000-0000000000bb'

const models = compileRecords(ENTRY)
const model = models.types.get('joint')
if (model === undefined) throw new Error('no joints')

/** What a cell stands for, written from the view by hand: the field, how a request says a value of it, and one. */
interface Cell {
  readonly field: string
  readonly raw: (value: unknown) => Record<string, unknown>
  readonly good: unknown
  /** Values its limits refuse. */
  readonly bad: readonly unknown[]
}
const plain = (field: string, good: unknown, ...bad: readonly unknown[]): Cell => ({
  ...{ field, good, bad },
  raw: (value) => ({ [field]: value }),
})
const side = (item: string, name: string): Cell => ({
  ...{ field: `sides.${name}`, good: 'x', bad: ['x'.repeat(501)] },
  raw: (value) => ({ sides: { [item]: { [name]: value } } }),
})
const place = (slot: number): Cell => ({
  ...{ field: 'hands', good: OTHER_ID, bad: ['nobody'] },
  raw: (id) => ({ hands: { set: [{ slot, id }] } }),
})
const several = (field: string): Cell => ({
  ...{ field, good: OTHER_ID, bad: ['nobody'] },
  raw: (id) => ({ [field]: { replace: [{ id }] } }),
})
const CELLS: Readonly<Record<string, Cell>> = {
  firm: plain('firm', THEM, 'nobody'),
  tester: plain('tester', THEM, 'nobody'),
  plan: plain('plan', { id: OTHER_ID }, OTHER_ID),
  piece: plain('piece', { id: OTHER_ID }, OTHER_ID),
  joint_no: plain('joint_no', 'A1', '1A', null),
  grade: plain('grade', 'x', 'x'.repeat(501), null),
  zone: plain('zone', 'north', 'west'),
  ways: plain('ways', ['north', 'south'], 'north'),
  size: plain('size', 0.375, 0.1, 61, 0.1875),
  span: plain('span', { from: 1.5, to: 2 }, { from: 1.55, to: 2 }),
  made_on: plain('made_on', '2026-12-24', '24.12.2026'),
  remarks: plain('remarks', 'x', 'x'.repeat(10_001)),
  // of a spare more is asked
  is_spare: plain('is_spare', false, 'yes'),
  spare_of: plain('spare_of', 'x', 'x'.repeat(501)),
  'hands[0]': place(0),
  'hands[1]': place(1),
  gang: several('gang'),
  helpers: several('helpers'),
  boss: plain('boss', OTHER_ID, 'nobody'),
  photo: plain('photo', 'x'),
  volume: plain('volume', 1),
  serial: plain('serial', 'J-001'),
  created_at: plain('created_at', '2026-12-24'),
  ...Object.fromEntries(
    ['left', 'right', 'old'].flatMap((item) =>
      ['heat', 'metal'].map((name) => [`${item}.${name}`, side(item, name)]),
    ),
  ),
}

/** Whoever is only the second party of what they open can name nobody else as that. */
const valuesOf = ({ field, good }: Cell): readonly unknown[] =>
  field === 'tester' ? [good, US] : [good]
const FIRMS = [{ firm: US }, { firm: THEM }, { tester: US }, {}]

const PARTIES = [US, THEM, null]
/** Every joint there can be, as far as the rights look at it. */
const JOINTS: readonly RecordParties[] = PARTIES.flatMap((owner) =>
  PARTIES.flatMap((second) =>
    PARTIES.flatMap((creator) =>
      [true, false].map((assigned) => ({ owner, second, creator, assigned })),
    ),
  ),
)

/** Whether the server takes the value on some joint that is there. */
const isChanged = (access: Access, cell: Cell, joints = JOINTS): boolean =>
  access.record('joint', 'update') !== null &&
  joints.some((parties) => {
    const marks = (access.record('joint', 'read')?.permits ?? []).map(() => true)
    const target = writeTarget(access, ['joint', 'update'], { marks, parties })
    return valuesOf(cell).some((value) => {
      return checkUpdate(access, 'joint', target, { [cell.field]: value }).ok
    })
  })

/** Whether the server opens some joint with it. */
const isOpened = (access: Access, cell: Cell): boolean =>
  FIRMS.some((firms) =>
    valuesOf(cell).some(
      (value) => checkCreate(access, 'joint', { ...firms, [cell.field]: value }).ok,
    ),
  )

type Checked = 'taken' | 'refused'
function checked(cell: Cell, value: unknown, isNew: boolean): Checked {
  const data = { sides: { left: {}, right: {}, old: { heat: 'x' } } }
  const now = {
    data,
    visibleLinks: Object.fromEntries(
      ['plan', 'piece', 'hands', 'gang', 'helpers'].map((name) => [name, new Map()]),
    ),
    allRows: {},
  }
  if (model === undefined) throw new Error('no joints')
  const all = {
    ...{ firm: US, plan: { id: OTHER_ID }, joint_no: 'A1', grade: 'x' },
    hands: { set: [{ slot: 0, id: OTHER_ID }] },
  }
  const raw = cell.raw(value)
  const answer = checkWrite({
    ...{ model, id: NEW_ID, now: isNew ? null : now, sees: () => true },
    raw: isNew ? { ...all, ...raw } : raw,
    clock: clockAt(new Date('2026-12-24T09:00:00Z'), 'Europe/Istanbul'),
  })
  return answer.ok ? 'taken' : 'refused'
}

const pick = <T>(next: Random, all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
const some = <T>(next: Random, all: readonly T[], share: number): readonly T[] =>
  all.filter(() => next() < share)

const PATHS = [
  ...['tester', 'piece', 'zone', 'ways', 'size', 'span', 'made_on', 'remarks', 'is_spare'],
  ...['spare_of', 'hands', 'gang', 'gang.share', 'helpers', 'boss', 'sides', 'sides.heat'],
]
function randomRole(next: Random, paths = PATHS): object {
  const actions = ['read', ...some(next, ['create', 'update'], 0.6)]
  return role({
    party_scope: pick(next, ['all', 'own', 'own', 'assigned']),
    records: { ...RECORDS, joint: actions },
    hidden_fields: { joint: some(next, paths, 0.15) },
    readonly_fields: { joint: some(next, [...paths, 'plan', 'joint_no', 'firm'], 0.2) },
  })
}

describe('what a table says of its cells', () => {
  it('has a joint of every kind of answer to compare with', () => {
    expect(Object.keys(CELLS).sort()).toEqual(
      viewDefinition(effectiveAccess(compileAccess(ENTRY), person(['writer'])), 'joints', {
        models,
      })
        ?.view.columns.map(({ path }) => path)
        .filter((path) => !['plan.zone', 'hands[1].nick'].includes(path))
        .sort(),
    )
    expect(JOINT_VIEW.edit).toBe('inline')
  })

  it('is what the check of the rights answers, for people with roles at random', () => {
    const next = random(24)
    const seen = { create: 0, update: 0, both: 0, none: 0 }
    for (let round = 0; round < ROUNDS; round += 1) {
      const definition = change(
        ENTRY,
        ...['one', 'two'].map((id) => ({ at: ['roles', id], set: randomRole(next) })),
      )
      const roles = pick(next, [['one'], ['one', 'two']])
      const access = effectiveAccess(compileAccess(definition), person(roles))
      const view = viewDefinition(access, 'joints', { models })?.view
      for (const { path, write } of view?.columns ?? []) {
        const cell = CELLS[path]
        if (cell === undefined) continue
        const isShut = checked(cell, cell.good, false) === 'refused'
        const update = !isShut && isChanged(access, cell)
        const create = checked(cell, cell.good, true) === 'taken' && isOpened(access, cell)
        const said = write === undefined ? 'none' : (write.only ?? 'both')
        const expected = update ? (create ? 'both' : 'update') : create ? 'create' : 'none'
        expect([path, said], `round ${String(round)}`).toEqual([path, expected])
        if (write !== undefined) expect(write.field).toBe(cell.field)
        seen[expected] += 1
      }
    }
    // each answer came up, so each was compared
    expect(Object.values(seen).every((count) => count > ROUNDS)).toBe(true)
  }, 60_000)

  it('is that of joints which are nobody’s own, too', () => {
    const next = random(25)
    const unowned = Object.fromEntries(
      Object.entries(JOINT).filter(([name]) => name !== 'party_field'),
    )
    const nobodys = JOINTS.filter(({ owner }) => owner === null)
    // whoever opens only what they are the second party of has to be able to say so
    const paths = PATHS.filter((path) => path !== 'tester')
    const seen = { create: 0, update: 0, both: 0, none: 0 }
    for (let round = 0; round < ROUNDS; round += 1) {
      const definition = change(
        ENTRY,
        { at: ['record_types', 'joint'], set: unowned },
        ...['one', 'two'].map((id) => ({ at: ['roles', id], set: randomRole(next, paths) })),
      )
      const roles = pick(next, [['one'], ['one', 'two']])
      const access = effectiveAccess(compileAccess(definition), person(roles))
      const view = viewDefinition(access, 'joints', { models: compileRecords(definition) })?.view
      for (const path of ['tester', 'joint_no', 'size']) {
        const column = view?.columns.find((one) => one.path === path)
        if (column === undefined) continue
        const cell = CELLS[path] as Cell
        const [update, create] = [isChanged(access, cell, nobodys), isOpened(access, cell)]
        const expected = update ? (create ? 'both' : 'update') : create ? 'create' : 'none'
        const said = column.write === undefined ? 'none' : (column.write.only ?? 'both')
        expect([path, said], `round ${String(round)}`).toEqual([path, expected])
        seen[expected] += 1
      }
    }
    expect(Object.values(seen).every((count) => count > ROUNDS / 10)).toBe(true)
  }, 60_000)

  it('has the limits the check of the values keeps', () => {
    const access = effectiveAccess(compileAccess(ENTRY), person(['writer']))
    const view = viewDefinition(access, 'joints', { models })?.view
    const cells = (view?.columns ?? []).flatMap(({ path, write }) =>
      write === undefined ? [] : [[path, write] as const],
    )
    expect(cells.length).toBeGreaterThan(20)
    for (const [path, write] of cells) {
      const cell = CELLS[path] as Cell
      expect(
        cell.bad.map((value) => checked(cell, value, false)),
        path,
      ).toEqual(cell.bad.map(() => 'refused'))
      expect(isEmptied(cell), path).toBe(!write.required)
    }
    const limits = (path: string): Partial<CellWrite> | undefined =>
      cells.find(([name]) => name === path)?.[1]
    expect(limits('size')).toMatchObject({ min: 0.125, max: 60, decimals: 3 })
    expect(limits('joint_no')?.pattern).toBe('^[A-Z][0-9]+$')
  })
})

/** Whether the cell of a joint that is there can be left without a value. */
function isEmptied(cell: Cell): boolean {
  if (cell.field === 'gang' || cell.field === 'helpers')
    return (
      checked({ ...cell, raw: () => ({ [cell.field]: { replace: [] } }) }, null, false) === 'taken'
    )
  return checked(cell, null, false) === 'taken'
}
