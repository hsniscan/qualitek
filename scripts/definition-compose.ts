// TypeScript counterpart of tools/compose.py: compose one flat project definition from a skeleton and packages.
// Usage: node scripts/definition-compose.ts packages/example.project.json [--packages core,welding]
//          [--packages-dir packages] [--out some/where.json]
// Output (default packages/_build/<name>[.<a>+<b>].definition.json) is byte-identical to the Python tool's.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { renderProblem, writeJson } from '../libs/definition/src/index.ts'
import { ComposeError } from '../libs/definition/src/compose/package-load.ts'
import { composeSkeletonFile, defaultOut, relPath } from '../libs/definition/src/node/index.ts'

const root: string = join(dirname(fileURLToPath(import.meta.url)), '..')
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    packages: { type: 'string' },
    'packages-dir': { type: 'string', default: join(root, 'packages') },
    out: { type: 'string' },
  },
})
const skeleton = positionals[0]
if (skeleton === undefined || positionals.length > 1) {
  process.stderr.write(
    'usage: definition-compose <skeleton.json> [--packages a,b] [--packages-dir dir] [--out file]\n',
  )
  process.exit(2)
}
const subset = values.packages
  ?.split(',')
  .map((x) => x.trim())
  .filter((x) => x !== '')
try {
  const definition = composeSkeletonFile(skeleton, {
    packagesDir: values['packages-dir'],
    ...(subset !== undefined && subset.length > 0 ? { packages: subset } : {}),
  })
  const out = values.out ?? defaultOut(skeleton, subset, join(root, 'packages', '_build'))
  mkdirSync(dirname(resolve(out)), { recursive: true })
  writeFileSync(out, writeJson(definition), 'utf8')
  const count = (k: string): number => Object.keys(definition[k] ?? {}).length
  const counts = ['modules', 'record_types', 'rules', 'metrics', 'views', 'roles'].map(
    (k) => `${k} ${String(count(k))}`,
  )
  const pkgs = Object.keys((definition['project'] as Record<string, object>)['packages'] ?? {})
  process.stdout.write(
    `OK: wrote ${relPath(out)} from packages ${pkgs.join(', ')} (${counts.join(', ')})\n`,
  )
} catch (e) {
  if (!(e instanceof ComposeError)) throw e
  process.stdout.write(`FAILED: ${String(e.problems.length)} problem(s)\n`)
  for (const p of e.problems) process.stdout.write(`  - ${renderProblem(p)}\n`)
  process.exit(1)
}
