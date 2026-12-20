// Finds a Python 3 interpreter: python3 (Linux, macOS) or python (Windows; "python3" may be the Store stub).
import { spawnSync } from 'node:child_process'

const CANDIDATES: readonly string[] =
  process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']

function isPython3(command: string): boolean {
  const result = spawnSync(command, ['-c', 'import sys; sys.exit(sys.version_info[0] != 3)'], {
    stdio: 'ignore',
  })
  return result.status === 0
}

/** The interpreter command; exits the process with a message when none is found. */
export function findPython(): string {
  const python = CANDIDATES.find(isPython3)
  if (python === undefined) {
    process.stderr.write(`Python 3 bulunamadı / not found (tried: ${CANDIDATES.join(', ')}).\n`)
    process.exit(1)
  }
  return python
}
