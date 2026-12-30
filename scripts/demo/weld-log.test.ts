// The sample is made by a program and read from a file: the two must say the same. The script leaves out what the
// version of a project has no place for, so a field the package renamed would be lost without a word (fitted, fill.ts):
// every name of the sample is therefore looked up in the ready packages.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { JsonObject } from '../../libs/definition/src/index.ts'
import { compileRecords } from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import { valueAt } from '../../libs/engine/src/records/model/fills.ts'
import { fitted } from './fill.ts'
import { sampleText, weldLogSample } from './weld-log.ts'

const models = compileRecords(readRealDefinition())
const { records } = weldLogSample()

it('is what the file says; after a change of it: node scripts/demo-sample.ts, with a higher VERSION', () => {
  const file = new URL('../../packages/_samples/weld_log.json', import.meta.url)
  // compared here: a difference of two megabytes is nothing to print
  expect(readFileSync(file, 'utf8') === sampleText(weldLogSample())).toBe(true)
})

it('has a line for every record', () => {
  const lines = sampleText(weldLogSample()).split('\n')
  expect(lines.filter((line) => line.startsWith('    {"type":'))).toHaveLength(records.length)
  expect(records).toHaveLength(3 + 36 + 12 + 40 + 120 + 3000)
})

it('names only fields the ready packages have', () => {
  const lost = records.filter(({ type, values }) => {
    const model = models.types.get(type)
    if (model === undefined) return true
    return JSON.stringify(fitted(model, () => true, values)) !== JSON.stringify(values)
  })
  expect(lost.slice(0, 3)).toEqual([])
})

// a rate it wrote would be the person's, and no rule would ever write over it (decision 0030)
it('leaves what the rules give to the rules: no rate and no number of a rule', () => {
  const said = records.flatMap(({ type, values }) =>
    (models.fills.get(type) ?? [])
      .flatMap(({ pairs }) => pairs.flatMap(({ parts }) => parts.map(({ place }) => place)))
      .filter((place) => valueAt(values as JsonObject, place) !== null),
  )
  expect(models.fills.get('weld')?.length).toBe(1)
  expect(said).toEqual([])
})
