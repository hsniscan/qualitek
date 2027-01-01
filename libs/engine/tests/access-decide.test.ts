// Who proposes a value and who says yes to it (decision 0034 §7), by the roles alone. The table of the ready roles is
// written by hand from decisions 196, 205 and 211; on records it is tests/db/proposals-random.db.test.ts.
import { describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess } from '../src/index.ts'
import type { Access } from '../src/index.ts'
import { mayDecide } from '../src/access/decide.ts'
import { canWait, fieldAt } from '../src/access/fields.ts'
import { rowMarks } from '../src/access/row-marks.ts'
import { rowParties } from '../src/access/row-parties.ts'
import type { RecordParties } from '../src/access/row-parties.ts'
import { PROPOSAL_DEFINITION } from './db/proposals-world.ts'
import { person, readRealDefinition, THEM, US } from './support.ts'

const READY = compileAccess(readRealDefinition())
const MADE_UP = compileAccess(PROPOSAL_DEFINITION)
const ready = (...roles: string[]): Access => effectiveAccess(READY, person(roles))
const as = (...roles: string[]): Access => effectiveAccess(MADE_UP, person(roles))
const decidersOf = (access: Access, type: string, path: string): readonly (string | null)[] =>
  access.deciding(type, path)?.permits.map(({ role }) => role) ?? []
const proposes = (access: Access, type: string, path: string): boolean =>
  access.record(type, 'update')?.permits.some(({ proposable }) => proposable.has(path)) === true

describe('the ready roles', () => {
  const VT = ['vt_date', 'vt_report_no', 'vt_result']
  const NDT = [
    ...['request', 'report', 'report_date', 'technique', 'result', 'defect', 'defect_type'],
    ...['defect_length_mm', 'film_no'],
  ].map((name) => `ndt.${name}`)
  /** Role: whether it says yes to VT and to NDT, and whether what it brings of NDT waits for one. */
  const TABLE: Readonly<Record<string, readonly [vt: boolean, ndt: boolean, asks: boolean]>> = {
    project_manager: [true, true, false],
    qc_engineer: [true, true, false],
    welding_engineer: [true, true, false],
    qc_inspector: [true, false, true],
    construction_engineer: [false, false, true],
    subcon_quality: [false, false, true],
    client_qc: [false, false, false],
    third_party: [false, false, false],
    read_only: [false, false, false],
    ndt_contractor: [false, false, false],
    client_commissioning: [false, false, false],
  }
  it('are all in the table', () => {
    expect([...READY.roles.keys()].sort()).toEqual(Object.keys(TABLE).sort())
  })
  it.each(Object.entries(TABLE))('%s', (id, [vt, ndt, asks]) => {
    const access = ready(id)
    for (const path of VT) {
      expect(decidersOf(access, 'weld', path), path).toEqual(vt ? [id] : [])
      expect(proposes(access, 'weld', path), path).toBe(false)
    }
    for (const path of NDT) {
      expect(decidersOf(access, 'weld', path), path).toEqual(ndt ? [id] : [])
      expect(proposes(access, 'weld', path), path).toBe(asks)
    }
    // what names nobody waits for nobody
    expect(access.deciding('weld', 'weld_date')).toBeNull()
  })
  it('the owner of the account says yes by a role too', () => {
    const owner = person([], { accountOwner: true, isMember: false, partyId: null })
    expect(effectiveAccess(READY, owner).deciding('weld', 'vt_result')).toBeNull()
  })
})

describe('roles together', () => {
  it('are chosen before a wider one stands in for them', () => {
    // `site` writes all that `narrow` does, on every record, and is asked about none of it
    expect(
      as('site', 'narrow')
        .record('sheet', 'update')
        ?.permits.map((p) => p.role),
    ).toContain('site')
    const access = as('site', 'narrow')
    expect(decidersOf(access, 'sheet', 'tests.paper')).toEqual(['narrow'])
    expect(access.deciding('sheet', 'tests.paper')?.permits[0]?.reach).not.toBe('all')
    expect(decidersOf(as('main', 'sub'), 'sheet', 'tests.paper')).toEqual(['main'])
  })
  it('a wider role that may not propose leaves the narrow one that may', () => {
    const closed = structuredClone(PROPOSAL_DEFINITION) as never as {
      roles: Record<string, { readonly_fields?: object }>
    }
    const { site } = closed.roles
    if (site === undefined) throw new Error('no such role')
    site.readonly_fields = { sheet: ['mark'] }
    const access = effectiveAccess(compileAccess(closed as never), person(['site', 'sub']))
    expect(proposes(access, 'sheet', 'mark')).toBe(true)
    expect(access.record('sheet', 'update')?.permits.map((p) => p.role)).toEqual(['site', 'sub'])
    // one that uploads it by itself has no need to
    expect(as('main', 'sub').record('sheet', 'update')?.permits).toHaveLength(1)
  })
  it('asked again, the grant is the same object', () => {
    const access = as('main')
    expect(access.deciding('sheet', 'seal')).toBe(access.deciding('sheet', 'seal'))
  })
})

it('only one plain value waits: no company, no link, nothing of a table', () => {
  const sheet = MADE_UP.types.get('sheet')
  const waits = (path: string): boolean => canWait(sheet, path)
  expect(['seal', 'mark', 'tests.paper'].map(waits)).toEqual([true, true, true])
  expect(['firm_seal', 'plan', 'tests', 'none', 'tests.none'].map(waits)).not.toContain(true)
  expect(fieldAt(MADE_UP.types.get('thing'), 'limits.top')?.kind).toBe('value')
  expect(canWait(MADE_UP.types.get('thing'), 'limits.top')).toBe(false)
  expect(as('main').deciding('sheet', 'firm_seal')).toBeNull()
})

describe('one record', () => {
  const nobody = { owner: null, second: null, creator: null, assigned: false }
  const ask = (
    access: Access,
    path: string,
    parties: RecordParties,
    { covered = true, ids = ['r', 'r'] }: { covered?: boolean; ids?: readonly string[] } = {},
  ): boolean => {
    const [read, asked] = [access.record('sheet', 'read'), access.deciding('sheet', path)]
    if (read === null || asked === null) return false
    const marks = rowMarks(
      read,
      read.permits.map(() => covered),
      ids[0] ?? '',
    )
    return mayDecide(
      access,
      { type: 'sheet', path },
      { marks, parties: rowParties(asked, parties, ids[1] ?? '') },
    )
  }
  it('is decided by who has it as their own work', () => {
    expect(ask(as('narrow'), 'tests.paper', { ...nobody, owner: US })).toBe(true)
    expect(ask(as('narrow'), 'tests.paper', { ...nobody, second: US })).toBe(true)
  })
  it('and not by who only sees it through a link, whatever wider role they have beside', () => {
    expect(ask(as('narrow'), 'tests.paper', { ...nobody, owner: THEM })).toBe(false)
    expect(ask(as('narrow', 'site'), 'tests.paper', { ...nobody, owner: THEM })).toBe(false)
  })
  it('nor by who does not see it, or not the field', () => {
    expect(ask(as('main'), 'seal', nobody)).toBe(true)
    expect(ask(as('main'), 'seal', nobody, { covered: false })).toBe(false)
    expect(ask(as('checker'), 'tests.paper', nobody)).toBe(false)
  })
  it('is asked with its own marks and parties', () => {
    expect(() => ask(as('main'), 'seal', nobody, { ids: ['r', 'q'] })).toThrow('two records')
  })
})
