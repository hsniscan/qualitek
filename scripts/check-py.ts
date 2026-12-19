// Runs the Python reference tools in order with whichever interpreter exists:
// python3 (Linux, macOS) or python (Windows). Exits with the first failing step's code.
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root: string = join(dirname(fileURLToPath(import.meta.url)), '..')

const STEPS: readonly (readonly string[])[] = [
  ['tools/compose.py', 'packages/example.project.json'],
  ['tools/validate.py', 'packages/_build/example.definition.json'],
  ['tools/break_tests.py'],
]

// On Windows "python3" may be the Microsoft Store stub, so "python" is tried first there.
const CANDIDATES: readonly string[] =
  process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']

function isPython3(command: string): boolean {
  const result = spawnSync(command, ['-c', 'import sys; sys.exit(sys.version_info[0] != 3)'], {
    stdio: 'ignore',
  })
  return result.status === 0
}

const python: string | undefined = CANDIDATES.find(isPython3)
if (python === undefined) {
  process.stderr.write(`Python 3 bulunamadı / not found (tried: ${CANDIDATES.join(', ')}).\n`)
  process.exit(1)
}

for (const step of STEPS) {
  process.stdout.write(`$ ${python} ${step.join(' ')}\n`)
  const result = spawnSync(python, step, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
