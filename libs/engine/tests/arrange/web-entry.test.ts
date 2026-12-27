// `@qualitek/engine/arrange` goes to the browser with the screens (decision 0031, 6b-6): it brings nothing but itself.
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { loadedWith } from '../loaded-with.ts'
import { ROOT } from '../support.ts'

it('loads its own files and no library', () => {
  const { files, others } = loadedWith(join(ROOT, 'libs', 'engine', 'src', 'arrange', 'index.ts'))
  expect(others).toEqual([])
  expect(files.toSorted()).toEqual(
    ['blocks', 'index', 'moves'].map((name) => `libs/engine/src/arrange/${name}.ts`),
  )
})
