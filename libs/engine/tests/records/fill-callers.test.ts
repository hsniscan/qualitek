// The rows of a rule table are read without a look at the rights of the person (decision 0030 §3): what is read must
// never reach an answer. So only filling in, putting them to what stands and undoing may ask for them, and nothing of it is given outside.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT } from '../support.ts'

const SRC = join(ROOT, 'libs', 'engine', 'src')
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts'))
  .map((name) => [name.replaceAll('\\', '/'), readFileSync(join(SRC, name), 'utf8')] as const)
const naming = (word: string): readonly string[] =>
  files.flatMap(([name, text]) => (text.includes(word) ? [name] : [])).toSorted()

it.each([
  [
    'readRuleRows',
    [
      ...['records/undo/read-fills.ts', 'records/write/fill-records.ts'],
      'records/write/standing-fills.ts',
    ],
  ],
  // it asks for the right to put the rules to every record, and gives the rows to nobody without it
  ['rulesNow', ['records/write/apply-fills.ts']],
  ['lookThrough', ['records/write/apply-fills.ts']],
  ['standingFills', ['access/view-definition.ts', 'records/write/standing-fills.ts']],
  ['withFills', ['records/write/prepare.ts']],
  ['readFills', ['records/undo/undo-operation.ts']],
])('%s is asked for in few places', (word, places) => {
  const home = files.find(([, text]) => text.includes(`function ${word}(`))?.[0]
  expect(naming(word).filter((name) => name !== home)).toEqual(places)
})

it('gives nothing of the rules to the server but what the log is told', () => {
  const entry = files.find(([name]) => name === 'index.ts')?.[1] ?? ''
  expect(entry).not.toMatch(/fill-facts|fill-records|read-fills|fill-rights/u)
  expect(relative(ROOT, SRC)).not.toBe('')
})
