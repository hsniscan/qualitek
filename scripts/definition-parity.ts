// Parity of the TypeScript definition library with the Python reference tools (needs Python 3 + jsonschema).
// 1. Every tools/break_tests.py case (definition, raw-file, package-folder, positive), the valid example and 60
//    seeded schema-level mutations of it (tools/parity_cases.py): the same input file goes to both validators;
//    verdicts and the sets of reported lines must be equal.
// 2. The case ids of tools/break_tests.py and of the TypeScript break cases must be the same.
// 3. Compose output must be byte-identical for the full example, core only and core+welding.
// 4. Install (decision 0012 §11): the skeleton the server composes (fixed made-up name, packages in catalog order),
//    replayed as applyPatch(EMPTY_INSTALL_BASE, installPatch(compose(...))), must equal tools/compose.py's output
//    byte for byte for core; core+welding; core+welding+piping.
// Usage: node scripts/definition-parity.ts   (exit 1 on any difference)
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyPatch,
  canonicalPackageSet,
  catalogOrder,
  composeProject,
  countErrors,
  EMPTY_INSTALL_BASE,
  installPatch,
  loadPackage,
  renderError,
  renderProblem,
  writeJson,
} from '../libs/definition/src/index.ts'
import type { DefinitionError } from '../libs/definition/src/index.ts'
import { ComposeError } from '../libs/definition/src/compose/package-load.ts'
import {
  composeSkeletonFile,
  readPackageSource,
  readRoleMembers,
  validateDefinitionFile,
  validatePackageFolder,
} from '../libs/definition/src/node/index.ts'
import { ALL_CASE_IDS } from '../libs/definition/src/testing/break-cases.ts'
import { COMPOSE_CASES, skeletonFor } from '../libs/definition/src/testing/compose-cases.ts'
import { findPython } from './python.ts'

const root: string = join(dirname(fileURLToPath(import.meta.url)), '..')
const python: string = findPython()
const work: string = mkdtempSync(join(tmpdir(), 'qualitek-parity-'))
let failures = 0

function fail(msg: string): void {
  failures += 1
  process.stdout.write(`  DIFF ${msg}\n`)
}

function run(args: readonly string[], allowFailure = false): { status: number; stdout: string } {
  const r = spawnSync(python, args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  })
  const ok = r.status === 0 || (allowFailure && r.status === 1 && !r.stderr.includes('Traceback'))
  if (!ok) throw new Error(`python ${args.join(' ')} failed:\n${r.stdout}${r.stderr}`)
  return { status: r.status ?? 1, stdout: r.stdout }
}

interface Case {
  readonly id: string
  readonly kind: string
  readonly args: readonly string[]
  readonly exit: number
  readonly lines: readonly string[]
}

function tsValidate(args: readonly string[]): DefinitionError[] {
  const membersAt = args.indexOf('--role-members')
  let options = {}
  if (membersAt >= 0) {
    const m = readRoleMembers(args[membersAt + 1] ?? '')
    if ('kind' in m) return [m as DefinitionError]
    options = { roleMembers: m }
  }
  const pkgAt = args.indexOf('--package')
  if (pkgAt >= 0) return validatePackageFolder(args[pkgAt + 1] ?? '', options)
  return validateDefinitionFile(args[0] ?? '', options)
}

function sameLines(a: readonly string[], b: readonly string[]): boolean {
  const x = [...a].sort()
  const y = [...b].sort()
  return x.length === y.length && x.every((l, i) => l === y[i])
}

function checkCases(): Case[] {
  run(['tools/parity_cases.py', work])
  const cases = JSON.parse(readFileSync(join(work, 'manifest.json'), 'utf8')) as Case[]
  for (const c of cases) {
    const errors = tsValidate(c.args)
    const lines = errors.map(renderError)
    const pyFails = c.exit !== 0
    const tsFails = errors.length > 0
    const ok = pyFails === tsFails && sameLines(c.lines, lines)
    process.stdout.write(
      `${ok ? 'same' : 'DIFF'} ${c.id} (${c.kind}): python ${pyFails ? 'fails' : 'passes'} with ${String(c.lines.length)} line(s), typescript ${tsFails ? 'fails' : 'passes'} with ${String(countErrors(errors))} error(s)\n`,
    )
    if (!ok) {
      failures += 1
      for (const l of c.lines.filter((x) => !lines.includes(x)))
        process.stdout.write(`    only python:     ${l}\n`)
      for (const l of lines.filter((x) => !c.lines.includes(x)))
        process.stdout.write(`    only typescript: ${l}\n`)
    }
  }
  return cases
}

function checkCaseIds(cases: readonly Case[]): void {
  const py = new Set(cases.filter((c) => c.kind !== 'fuzz' && c.id !== 'example').map((c) => c.id))
  const ts = new Set(ALL_CASE_IDS)
  const onlyPy = [...py].filter((id) => !ts.has(id))
  const onlyTs = [...ts].filter((id) => !py.has(id))
  if (onlyPy.length > 0) fail(`break cases missing in TypeScript: ${onlyPy.join(', ')}`)
  if (onlyTs.length > 0) fail(`break cases missing in Python: ${onlyTs.join(', ')}`)
  process.stdout.write(
    `case ids: python ${String(py.size)}, typescript ${String(ts.size)}${onlyPy.length + onlyTs.length === 0 ? ', same' : ''}\n`,
  )
}

function checkCompose(): void {
  const skeleton = join(root, 'packages', 'example.project.json')
  const variants: readonly (readonly string[] | undefined)[] = [
    undefined,
    ['core'],
    ['core', 'welding'],
  ]
  for (const subset of variants) {
    const name = subset === undefined ? 'full' : subset.join('+')
    const out = join(work, `compose.${name}.json`)
    const args = [
      'tools/compose.py',
      skeleton,
      '--out',
      out,
      ...(subset ? ['--packages', subset.join(',')] : []),
    ]
    run(args)
    let ts: string
    try {
      const opts = { packagesDir: join(root, 'packages'), ...(subset ? { packages: subset } : {}) }
      ts = writeJson(composeSkeletonFile(skeleton, opts))
    } catch (e) {
      if (!(e instanceof ComposeError)) throw e
      fail(`compose ${name}: typescript failed: ${e.problems.map(renderProblem).join('; ')}`)
      continue
    }
    const py = readFileSync(out, 'utf8')
    if (py === ts)
      process.stdout.write(`same compose ${name} (${String(Buffer.byteLength(ts))} bytes)\n`)
    else fail(`compose ${name}: output differs from tools/compose.py`)
  }
}

const PACKAGE_FOLDER = /^[a-z][a-z0-9_]{0,63}$/
const INSTALL_SETS: readonly (readonly string[])[] = [
  ['core'],
  ['core', 'welding'],
  ['core', 'welding', 'piping'],
]

/** Catalog order of the package folders the server would load (decision 0012 §1). */
function catalogIds(packagesDir: string): string[] {
  const folders = readdirSync(packagesDir).filter(
    (n) => PACKAGE_FOLDER.test(n) && existsSync(join(packagesDir, n, 'package.json')),
  )
  return catalogOrder(folders.map((id) => loadPackage(readPackageSource(packagesDir, id))))
}

function checkInstall(): void {
  const packagesDir = join(root, 'packages')
  const order = catalogIds(packagesDir)
  for (const set of INSTALL_SETS) {
    const ids = canonicalPackageSet([...set].reverse(), order)
    const name = ids.join('+')
    const skeleton = {
      project: { name: 'Kurulum eşliği / Install parity', languages: ['tr', 'en'], parties: [] },
      packages: ids,
    }
    const sk = join(work, `install.${name}.project.json`)
    const out = join(work, `install.${name}.json`)
    writeFileSync(sk, JSON.stringify(skeleton, null, 2), 'utf8')
    run(['tools/compose.py', sk, '--packages-dir', packagesDir, '--out', out])
    const composed = composeProject(
      skeleton,
      ids.map((id) => readPackageSource(packagesDir, id)),
    )
    const r = applyPatch(EMPTY_INSTALL_BASE, installPatch(composed))
    if (!r.ok) {
      fail(`install ${name}: applyPatch failed: ${r.errors.map(renderError).join('; ')}`)
      continue
    }
    const ts = writeJson(r.definition)
    if (readFileSync(out, 'utf8') === ts)
      process.stdout.write(`same install ${name} (${String(Buffer.byteLength(ts))} bytes)\n`)
    else fail(`install ${name}: replayed install patch differs from tools/compose.py`)
  }
}

/** Each compose scenario of src/testing/compose-cases.ts, written to disk and composed by both tools. */
function checkComposeCases(): void {
  for (const c of COMPOSE_CASES) {
    const dir = join(work, 'compose-cases', c.id)
    const pk = join(dir, 'packages')
    for (const [pid, files] of Object.entries(c.packages)) {
      mkdirSync(join(pk, pid), { recursive: true })
      for (const [name, content] of Object.entries(files)) {
        writeFileSync(
          join(pk, pid, name),
          typeof content === 'string' ? content : JSON.stringify(content, null, 2),
          'utf8',
        )
      }
    }
    const sk = join(dir, 'skeleton.json')
    writeFileSync(sk, JSON.stringify(c.skeleton ?? skeletonFor(c.requested), null, 2), 'utf8')
    const out = join(dir, 'out.json')
    const py = run(['tools/compose.py', sk, '--packages-dir', pk, '--out', out], true)
    const pyLines = py.stdout
      .split(/\r?\n/)
      .filter((l) => l.startsWith('  - '))
      .map((l) => l.slice(4))
    let tsLines: string[] = []
    let tsOut = ''
    try {
      tsOut = writeJson(composeSkeletonFile(sk, { packagesDir: pk }))
    } catch (e) {
      if (!(e instanceof ComposeError)) throw e
      tsLines = e.problems.map(renderProblem)
    }
    const same =
      py.status === 0
        ? tsLines.length === 0 && readFileSync(out, 'utf8') === tsOut
        : sameLines(pyLines, tsLines)
    const shown = (l: string): string =>
      l
        .replaceAll(pk + '\\', '<pk>/')
        .replaceAll(pk + '/', '<pk>/')
        .replaceAll(sk, '<sk>')
    process.stdout.write(
      `${same ? 'same' : 'DIFF'} compose case ${c.id}: ${String(pyLines.length)} problem(s)\n`,
    )
    if (process.env['PARITY_VERBOSE'] === '1')
      for (const l of pyLines) process.stdout.write(`    python: ${shown(l)}\n`)
    if (!same) {
      failures += 1
      for (const l of pyLines.filter((x) => !tsLines.includes(x)))
        process.stdout.write(`    only python:     ${shown(l)}\n`)
      for (const l of tsLines.filter((x) => !pyLines.includes(x)))
        process.stdout.write(`    only typescript: ${shown(l)}\n`)
    }
  }
}

try {
  if (process.env['PARITY_ONLY'] !== 'compose-cases') {
    const cases = checkCases()
    checkCaseIds(cases)
    checkCompose()
    checkInstall()
  }
  checkComposeCases()
} finally {
  rmSync(work, { recursive: true, force: true })
}
if (failures > 0) {
  process.stdout.write(`PARITY FAILED: ${String(failures)} difference(s)\n`)
  process.exit(1)
}
process.stdout.write('PARITY OK\n')
