// Which of the ready roles link the red cells of the weld log many at once (decision 0034 §4a). Written by hand from
// TYPED in ready-roles-writes.test.ts: who types into the cell links its texts.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { expect, it } from 'vitest'
import { opensForText } from '../src/access/opening.ts'
import { compileAccess, compileRecords, effectiveAccess } from '../src/index.ts'
import { bindPlace } from '../src/records/read/bind-check.ts'
import { change, person, readRealDefinition } from './support.ts'

const definition = readRealDefinition()
const [compiled, models] = [compileAccess(definition), compileRecords(definition)]
const PARTY = randomUUID()

/** 'yes'; 'yes, of any company' where the person does not see whose the weld is; or why not. */
const TOLD: Readonly<Record<string, string>> = {
  project_manager: 'yes',
  qc_engineer: 'yes',
  qc_inspector: 'yes',
  welding_engineer: 'yes',
  construction_engineer: 'yes',
  subcon_quality: 'yes',
  client_qc: 'field_read_only',
  third_party: 'field_read_only',
  read_only: 'field_read_only',
  // the wps and the welders of a weld are closed to it, and no weld is there for the last one
  ndt_contractor: 'unknown_field',
  client_commissioning: 'unknown_field',
}

it('is written down for every role', () => {
  expect(Object.keys(TOLD).sort()).toEqual(Object.keys(definition['roles'] as object).sort())
})

it.each(Object.entries(TOLD))('%s: %s', (role, told) => {
  const access = effectiveAccess(compiled, person([role]))
  const reader = { access, models, userId: PARTY, at: { projectId: PARTY } }
  for (const path of ['wps', 'welders[0]', 'welders[3]']) {
    const place = bindPlace(reader, { type: 'weld', path, text: 'X-09', party: PARTY })
    const said = place.ok ? (place.party === PARTY ? 'yes' : 'yes, of any company') : place.code
    expect([path, said]).toEqual([path, told])
  }
})

/** What is asked for a record opened from such a cell, and the field that says whose it is; '-': it is not opened. */
function openedFrom(of: JsonObject, role: string, path: string): string {
  const own = { access: compileAccess(of), models: compileRecords(of) }
  const access = effectiveAccess(own.access, person([role]))
  const reader = { access, models: own.models, userId: PARTY, at: { projectId: PARTY } }
  const place = bindPlace(reader, { type: 'weld', path, text: 'X-09', party: PARTY })
  const opens = place.ok ? opensForText(access, place.writer, place.field) : null
  if (opens === null) return '-'
  const asked = opens.form.sections.flatMap(({ fields }) => fields.map((one) => one.path))
  const isLocked = opens.preset?.locked === true
  return `${[opens.number.path, ...asked].join(' ')}; ${String(opens.owner)}${isLocked ? ' locked' : ''}`
}

it('a record is opened from there by whoever may open one of its type, and by nobody else (8-12c)', () => {
  const MAY = ['project_manager', 'welding_engineer']
  for (const role of Object.keys(TOLD)) {
    const may = MAY.includes(role)
    expect([role, openedFrom(definition, role, 'wps')]).toEqual([
      role,
      may ? 'wps_no process owner; owner' : '-',
    ])
    expect([role, openedFrom(definition, role, 'welders[0]')]).toEqual([
      role,
      may ? 'welder_no company; company' : '-',
    ])
  }
})

it('whoever opens only what is their own is not asked whose it is', () => {
  const opens = { at: ['roles', 'subcon_quality', 'records', 'wps'], set: ['read', 'create'] }
  expect(openedFrom(change(definition, opens), 'subcon_quality', 'wps')).toBe(
    'wps_no process owner; owner locked',
  )
})
