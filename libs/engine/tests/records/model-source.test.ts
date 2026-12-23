// The record model is used by the server and by the screens (decision 0019 §0): it reaches nothing a browser lacks.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT } from '../support.ts'

const FOLDER = join(ROOT, 'libs', 'engine', 'src', 'records', 'model')
const IMPORT = /^(import|export)( type)? [^'"]*? from '([^']+)'/gmu

it('imports only itself, the definition library, and types', () => {
  const imports = readdirSync(FOLDER).flatMap((file) =>
    [...readFileSync(join(FOLDER, file), 'utf8').matchAll(IMPORT)].map(([, , type, from = '']) => ({
      file,
      from,
      isType: type !== undefined,
    })),
  )
  expect(imports.length).toBeGreaterThan(50)
  const outside = imports.filter(
    ({ from, isType }) => !isType && !/^(?:\.\/|@qualitek\/definition(?:\/json)?$)/u.test(from),
  )
  expect(outside).toEqual([])
})
