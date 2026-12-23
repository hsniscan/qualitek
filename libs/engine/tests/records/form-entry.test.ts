// `@qualitek/engine/form` goes to the browser (decision 0023 §3): it must not bring the database, the validator of
// definitions or anything of Node along.
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT } from '../support.ts'

const ENTRY = join(ROOT, 'libs', 'engine', 'src', 'records', 'model', 'form.ts')
const IMPORT = /^(?:import|export)( type)? [^'"]*? from '([^']+)'/gmu

it('loads a handful of files of the record model, and only the smallest entry of the definition library', () => {
  const files = new Set<string>()
  const others = new Set<string>()
  const visit = (file: string): void => {
    if (files.has(file)) return
    files.add(file)
    for (const [, type, from = ''] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      if (type !== undefined) continue
      if (from.startsWith('.')) visit(join(dirname(file), from))
      else others.add(from)
    }
  }
  visit(ENTRY)
  expect([...others]).toEqual(['@qualitek/definition/json'])
  expect([...files].map((file) => relative(dirname(ENTRY), file)).toSorted()).toEqual([
    'form.ts',
    'frozen.ts',
    'limits.ts',
    'numbers.ts',
    'sentence.ts',
    'text.ts',
  ])
})
