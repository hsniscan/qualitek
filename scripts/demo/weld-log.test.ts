// The writer leaves out what the version of a project has no place for, so a field the package renamed would be lost
// without a word (fitted, fill.ts). Every name of the sample is therefore looked up in the ready packages.
import { expect, it } from 'vitest'
import { compileRecords } from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import { demoWeldLog } from './weld-log.ts'

it('names only fields the ready packages have', () => {
  const models = compileRecords(readRealDefinition())
  const party = '00000000-0000-4000-8000-000000000000'
  const parties = { main: party, subcontractors: [party, party, party] } as const
  const steps = demoWeldLog(party, parties, new Date('2026-12-23T09:00:00Z'))
  const unknown = new Set<string>()
  for (const { type, records } of steps) {
    const fields = models.types.get(type)?.fields
    for (const { values } of records)
      for (const [name, value] of Object.entries(values)) {
        const field = fields?.get(name)
        if (field === undefined) unknown.add(`${type}.${name}`)
        if (field?.type !== 'group') continue
        for (const [item, parts] of Object.entries(value as Record<string, object>))
          for (const part of Object.keys(parts))
            if (field.items.get(item)?.fields.has(part) !== true)
              unknown.add(`${type}.${name}.${item}.${part}`)
      }
  }
  expect([...unknown]).toEqual([])
})
