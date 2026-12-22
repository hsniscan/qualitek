// `pnpm check:packages` (decision 0012 §1): every package's current version and digest is in
// packages/catalog.lock.json, and every row the main branch has is still there unchanged. So
// content that changed under the same version number cannot be merged. Fails when origin/main cannot
// be read; skips the second check only when the main branch has no lock file yet. A folder that cannot
// be a package and a locked package without a folder fail too.
import {
  currentPackages,
  LOCK_PATH,
  lockProblems,
  MAIN_REF,
  readLock,
  readMainLock,
  repositoryRoot,
  runScript,
} from './catalog-lock.ts'

runScript(() => {
  const root = repositoryRoot()
  const main = readMainLock(root)
  const packages = currentPackages(root)
  const problems = lockProblems(readLock(root), main, packages)
  if (problems.length > 0) {
    for (const problem of problems) process.stderr.write(`${problem}\n`)
    process.exit(1)
  }
  if (main.state === 'absent') {
    process.stdout.write(
      `${MAIN_REF} üzerinde ${LOCK_PATH} henüz yok; ana dalla karşılaştırma atlandı / no lock file ` +
        'on the main branch yet; comparison skipped\n',
    )
  }
  process.stdout.write(
    `packages ok: ${packages.map((p) => `${p.id}@${p.version}`).join(', ') || '-'}\n`,
  )
})
