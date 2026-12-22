// The field model of the access layer: names, kinds and paths, read from the shared made-up packages.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { composeFixture, edited } from '../testing/access-fixtures.ts'
import type { PackageFiles } from '../testing/access-fixtures.ts'
import type { JsonObject } from '../json/value.ts'
import { accessModel } from './access-model.ts'
import type { AccessField } from './access-model.ts'

const FILE = join(
  ...[dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..'],
  ...['tools', 'fixtures', 'access_packages.json'],
)
const { packages } = JSON.parse(readFileSync(FILE, 'utf8')) as { packages: PackageFiles }
const rollup = { type: 'rollup', from: 'job.crew', aggregate: 'latest', field: 'doc' }
const nested = { type: 'link', to: 'person', through: { mark: { type: 'text' } } }
const model = accessModel(
  edited(composeFixture(packages, ['base', 'extra']), [
    { at: ['record_types', 'person', 'fields', 'last_doc'], set: rollup },
    { at: ['record_types', 'job', 'field_groups', 'checks', 'fields', 'by'], set: nested },
  ]) as JsonObject,
)
const field = (type: string, name: string): AccessField | undefined =>
  model.recordTypes.get(type)?.fields.get(name)

describe('accessModel', () => {
  it('knows whose record it is and what names it', () => {
    expect(model.recordTypes.get('call')).toMatchObject({
      module: 'jobs',
      key: ['call_no'],
      partyField: 'sender',
      secondField: 'receiver',
    })
    expect(model.recordTypes.has('step_event')).toBe(false)
  })

  it('tells the kinds of fields apart, also a rollup whose value is a link', () => {
    expect(field('job', 'crew')).toMatchObject({ kind: 'link', to: 'person', engineWritten: false })
    expect(field('person', 'last_doc')).toMatchObject({
      kind: 'link',
      to: 'doc',
      engineWritten: true,
    })
    expect(field('job', 'checks')?.items).toEqual(new Set(['k1', 'k2']))
    expect([...(field('job', 'readings')?.inner.values() ?? [])].map((f) => f.path)).toEqual([
      'readings.point',
      'readings.value',
    ])
    // a part of a part has no name of its own in a list: it follows the part it is in
    const by = field('job', 'checks')?.inner.get('by')
    expect([by?.path, by?.inner.get('mark')?.path]).toEqual(['checks.by', 'checks.by'])
  })

  it('marks what only the engine writes, and the module that added a field', () => {
    const engine = ['id', 'created_at', 'job_state', 'open_approved_by', 'double_cost']
    for (const name of engine) expect(field('job', name)?.engineWritten, name).toBe(true)
    expect(field('call', 'call_holder')?.engineWritten).toBe(true)
    expect(field('card', 'site_note')).toMatchObject({ module: 'site', engineWritten: false })
  })

  it('names the state field that a step field or the holder of the record tells about', () => {
    expect(field('job', 'open_approved_by')?.stateField).toBe('job_state')
    expect(field('job', 'open_submitted_at')?.stateField).toBe('job_state')
    expect(field('call', 'call_holder')?.stateField).toBe('call_state')
    for (const name of ['job_state', 'note', 'created_at', 'checks'])
      expect(field('job', name)?.stateField, name).toBeUndefined()
    expect(field('call', 'call_state')?.stateField).toBeUndefined()
  })

  it('tells the holders of two record types apart, also when they are named alike', () => {
    const held = ['workflows', 'spot_flow', 'held_by', 'field']
    const own = { at: ['record_types', 'doc', 'fields', 'call_holder'], set: { type: 'text' } }
    const d = edited(composeFixture(packages, ['base', 'extra']), [
      { at: held, set: 'call_holder' },
      own,
    ])
    const types = accessModel(d as JsonObject).recordTypes
    const states = ['call', 'spot', 'doc'].map(
      (type) => types.get(type)?.fields.get('call_holder')?.stateField,
    )
    expect(states).toEqual(['call_state', 'spot_state', undefined])
  })

  const steps = (type: string, path: string): (readonly [string, string])[] | undefined =>
    model.steps(type, path)?.map((s) => [s.type, s.path])

  it('follows a view path field by field, forwards only', () => {
    expect(steps('sheet', 'jobs.doc.title')).toEqual([
      ['sheet', 'jobs'],
      ['job', 'doc'],
      ['doc', 'title'],
    ])
    expect(steps('sheet', 'jobs[0].k2.result')).toEqual([
      ['sheet', 'jobs'],
      ['job', 'checks.result'],
    ])
    expect(steps('job', 'job_state.label')).toEqual([['job', 'job_state']])
    for (const path of ['', 'k1', 'k9.result', 'note.x', 'call.jobs', 'ghost'])
      expect(model.steps('job', path), path).toBeUndefined()
  })

  it('keeps every step of a link to its own type', () => {
    expect(steps('job', 'origin.origin.note')).toEqual([
      ['job', 'origin'],
      ['job', 'origin'],
      ['job', 'note'],
    ])
    expect(steps('job', 'origin.origin')).toHaveLength(2)
    expect(steps('job', 'origin.origin.origin.job_state.label')).toHaveLength(4)
  })

  it('says which item of a group and which place of a list is asked', () => {
    const at = { item: null, index: null }
    expect(model.steps('sheet', 'jobs[1].k2.result')).toEqual([
      { ...at, type: 'sheet', path: 'jobs', index: 1 },
      { ...at, type: 'job', path: 'checks.result', item: 'k2' },
    ])
    expect(model.steps('job', 'crew[12].name')?.[0]?.index).toBe(12)
    expect(model.steps('job', 'crew.name')).toEqual([
      { ...at, type: 'job', path: 'crew' },
      { ...at, type: 'person', path: 'name' },
    ])
    // the item is not known outside a rollup: nobody could be told which one to look at
    expect(model.steps('job', '{method}.result')).toBeUndefined()
  })
})
