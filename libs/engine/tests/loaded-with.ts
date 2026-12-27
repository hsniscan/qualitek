// Which files come along when one is loaded: for the entries that go to the browser with the screens.
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { ROOT } from './support.ts'

const JSON_ENTRY = join(ROOT, 'libs', 'definition', 'src', 'json', 'value.ts')
const IMPORT = /^(?:import|export)( type)? [^'"]*? from '([^']+)'/gmu

/** Every file that is loaded with one, and what it asks for that is no file of ours. */
export function loadedWith(entry: string): {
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
