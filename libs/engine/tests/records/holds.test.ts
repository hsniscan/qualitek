// The compiled fields say which values are people and parties (decision 0019 §7), so that none leaves untranslated.
import { describe, expect, it } from 'vitest'
import type { CompiledField } from '../../src/access/types.ts'
import { compileAccess } from '../../src/index.ts'
import { DEFINITION, readRealDefinition } from '../support.ts'

const all = (fields: ReadonlyMap<string, CompiledField>): readonly CompiledField[] =>
  [...fields.values()].flatMap((field) => [field, ...all(field.inner)])
const held = (definition: Parameters<typeof compileAccess>[0]): readonly string[] =>
  [...compileAccess(definition).types].flatMap(([type, { fields }]) =>
    all(fields).flatMap((f) => (f.holds === undefined ? [] : [`${type}.${f.path}: ${f.holds}`])),
  )

describe('compileAccess', () => {
  it('tells the people and the parties of a record', () => {
    const job = held(DEFINITION).filter((path) => path.startsWith('job.'))
    expect(job.sort()).toEqual([
      ...['job.created_by: person', 'job.open_approved_by: person'],
      ...['job.open_submitted_by: person', 'job.owner: party', 'job.updated_by: person'],
    ])
  })

  it('in the ready packages every field of these types, whoever writes it', () => {
    const own = held(readRealDefinition())
    const samples = [
      ...['isometric.uploaded_by: person', 'qualification.scope_approved_by: person'],
      ...['weld.company: party', 'weld.created_by: person', 'weld.fitup_approved_by: person'],
    ]
    expect(samples.filter((sample) => !own.includes(sample))).toEqual([])
  })
})

it('in the ready packages no value comes from where nobody can follow it', () => {
  const lost = held(readRealDefinition()).filter((path) => path.endsWith('unresolved'))
  expect(lost).toEqual([])
})
