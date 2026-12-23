// `@qualitek/engine/records` goes to the browser with the screens (decisions 0023 §3 and 0024 §2): it must not bring the database, the
// validator of definitions or anything of Node along.
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT } from '../support.ts'

const ENTRY = join(ROOT, 'libs', 'engine', 'src', 'records', 'model', 'web.ts')
const JSON_ENTRY = join(ROOT, 'libs', 'definition', 'src', 'json', 'value.ts')
const IMPORT = /^(?:import|export)( type)? [^'"]*? from '([^']+)'/gmu

/** Every file that is loaded with one, and what it asks for that is no file of ours. */
function loadedWith(entry: string): {
  readonly files: readonly string[]
  readonly others: readonly string[]
} {
  const files = new Set<string>()
  const others = new Set<string>()
  const visit = (file: string): void => {
    if (files.has(file)) return
    files.add(file)
    for (const [, type, from = ''] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      if (type !== undefined) continue
      if (from === '@qualitek/definition/json') visit(JSON_ENTRY)
      else if (from.startsWith('.')) visit(join(dirname(file), from))
      else others.add(from)
    }
  }
  visit(entry)
  return {
    files: [...files].map((file) => relative(ROOT, file).replaceAll('\\', '/')),
    others: [...others],
  }
}

it('loads a handful of files of the record model, and the smallest entry of the definition library', () => {
  const { files, others } = loadedWith(ENTRY)
  expect(others).toEqual([])
  expect(files.toSorted()).toEqual([
    'libs/definition/src/json/value.ts',
    ...[
      ...['errors', 'fold', 'frozen', 'ids', 'limits', 'numbers', 'overlap', 'sentence'],
      ...['text', 'times', 'values', 'web'],
    ].map((name) => `libs/engine/src/records/model/${name}.ts`),
  ])
})

it('finds what a file asks for', () => {
  const { files, others } = loadedWith(join(ROOT, 'libs', 'engine', 'src', 'index.ts'))
  expect(files.length).toBeGreaterThan(30)
  expect(others.length).toBeGreaterThan(1)
})
