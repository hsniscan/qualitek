// Regenerates libs/definition/src/generated/ (embedded schemas and types) from schema/*.json.
// Usage: node scripts/definition-codegen.ts [--check]   (--check: exit 1 when the committed files are stale)
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GENERATED_FILES, generateSources } from '../libs/definition/src/codegen/generate.ts'
import { parseJson } from '../libs/definition/src/json/parse.ts'
import { isObject } from '../libs/definition/src/json/value.ts'
import type { JsonObject } from '../libs/definition/src/json/value.ts'

const root: string = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir: string = join(root, 'libs', 'definition', 'src', 'generated')

function readObject(path: string): JsonObject {
  const v = parseJson(readFileSync(path, 'utf8'))
  if (!isObject(v)) throw new Error(`${path}: top level must be an object`)
  return v
}

const sources = await generateSources(
  {
    definitionSchema: readObject(join(root, 'schema', 'definition.schema.json')),
    packageSchema: readObject(join(root, 'schema', 'package.schema.json')),
  },
  readObject(join(root, '.prettierrc.json')),
)
const check: boolean = process.argv.includes('--check')
let stale = 0
for (const name of GENERATED_FILES) {
  const path = join(outDir, name)
  if (check) {
    const current = readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
    if (current !== sources[name]) {
      process.stderr.write(`stale: ${path}\n`)
      stale += 1
    }
  } else {
    writeFileSync(path, sources[name], 'utf8')
    process.stdout.write(`wrote ${path}\n`)
  }
}
if (stale > 0) {
  process.stderr.write('Run `pnpm codegen:definition` to regenerate.\n')
  process.exit(1)
}
