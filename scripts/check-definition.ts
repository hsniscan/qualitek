// `pnpm check:definition`: the TypeScript definition tools on the example, like `pnpm check:py` does in Python:
// generated files up to date, compose the example project, validate it, validate each package folder.
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root: string = join(dirname(fileURLToPath(import.meta.url)), '..')

const STEPS: readonly (readonly string[])[] = [
  ['scripts/definition-codegen.ts', '--check'],
  ['scripts/definition-compose.ts', 'packages/example.project.json'],
  ['scripts/definition-validate.ts', 'packages/_build/example.definition.json'],
  ['scripts/definition-validate.ts', '--package', 'packages/core'],
  ['scripts/definition-validate.ts', '--package', 'packages/welding'],
  ['scripts/definition-validate.ts', '--package', 'packages/piping'],
]

for (const step of STEPS) {
  process.stdout.write(`$ node ${step.join(' ')}\n`)
  const result = spawnSync(process.execPath, step, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
