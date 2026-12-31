// Who saw a field on the day it was taken away (decision 0031, `sees`; K25), by the rows the database function answers as
// well. In a definition that is there to be used it is what the rights of today say, when nothing it is worked out from is hidden.
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { entries, get, keys, str } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import { compileAccess, roleSeesField } from '../../src/index.ts'
import { readJson, readRealDefinition } from '../support.ts'

interface Row {
  readonly id: string
  readonly role: JsonValue
  readonly sees: boolean
  readonly definition?: string
  /** Left out: that of the file. */
  readonly field?: string
}
const { cases, definitions, type, field } = readJson('tools', 'fixtures', 'field_seen.json') as {
  readonly cases: readonly Row[]
  readonly definitions: Readonly<Record<string, JsonObject>>
  readonly type: string
  readonly field: string
}

describe('a role that sees a field', () => {
  it.each(cases.map((one) => [one.id, one] as const))('%s', (_id, one) => {
    const { role, sees, definition } = one
    const in_ = definitions[definition ?? 'whole'] as JsonObject
    expect(roleSeesField(in_, role, { type, field: one.field ?? field })).toBe(sees)
  })

  it('has rows for either answer', () => {
    expect(cases.filter(({ sees }) => sees).length).toBeGreaterThan(10)
    expect(cases.filter(({ sees }) => !sees).length).toBeGreaterThan(10)
  })

  it('is one of today that is not kept from it by what it is worked out from, for every ready role and column', () => {
    const real = readRealDefinition()
    const compiled = compileAccess(real)
    let [seen, unseen] = [0, 0]
    for (const [id, role] of entries(real['roles']))
      for (const [of, def] of entries(real['record_types'])) {
        const record = compiled.roles.get(id)?.records.get(of)
        const isRead = record?.hasModule === true && record.actions.has('read')
        const fixed = compiled.types.get(of)
        for (const name of keys(get(def, 'fields'))) {
          // a number and a company are never hidden; worked out and conditional ones follow their sources
          const own = get(get(def, 'fields'), name)
          const isWorkedOut = ['computed', 'rollup'].includes(str(get(own, 'type')) ?? '')
          const isFixed = [fixed?.partyField, fixed?.secondField, ...(fixed?.key ?? [])].includes(
            name,
          )
          if (isWorkedOut || isFixed || get(own, 'visible_when') !== undefined) continue
          const sees = isRead && record.visible.has(name)
          expect(roleSeesField(real, role, { type: of, field: name }), `${id} ${of}.${name}`).toBe(
            sees,
          )
          if (sees) seen += 1
          else unseen += 1
        }
      }
    expect(Math.min(seen, unseen)).toBeGreaterThan(500)
  })
})
