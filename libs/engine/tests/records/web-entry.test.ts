// `@qualitek/engine/records` goes to the browser with the screens (decisions 0023 §3 and 0024 §2): it must not bring the database, the
// validator of definitions or anything of Node along.
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { loadedWith } from '../loaded-with.ts'
import { ROOT } from '../support.ts'

const ENTRY = join(ROOT, 'libs', 'engine', 'src', 'records', 'model', 'web.ts')

it('loads a handful of files of the record model, and the smallest entry of the definition library', () => {
  const { files, others } = loadedWith(ENTRY)
  expect(others).toEqual([])
  expect(files.toSorted()).toEqual([
    'libs/definition/src/json/value.ts',
    ...[
      ...[
        'cell-parts',
        'errors',
        'fold',
        'frozen',
        'ids',
        'import-limits',
        'limits',
        'numbers',
        'option-name',
        'overlap',
      ],
      ...['place-text', 'sentence', 'text-to-keep', 'text', 'times', 'values', 'web'],
    ].map((name) => `libs/engine/src/records/model/${name}.ts`),
  ])
})

it('finds what a file asks for', () => {
  const { files, others } = loadedWith(join(ROOT, 'libs', 'engine', 'src', 'index.ts'))
  expect(files.length).toBeGreaterThan(30)
  expect(others.length).toBeGreaterThan(1)
})
