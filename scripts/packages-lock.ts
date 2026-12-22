// `pnpm packages:lock`: writes the digest of every package's current version into
// packages/catalog.lock.json (decision 0012 §1). A version locked on the main branch is published:
// when its content changed, nothing is written and the package's version has to be raised.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  currentPackages,
  FETCH_HINT,
  LOCK_PATH,
  readLock,
  readMainLock,
  repositoryRoot,
  runScript,
  updatedLock,
} from './catalog-lock.ts'

runScript(() => {
  const root = repositoryRoot()
  const main = readMainLock(root)
  if (main.state === 'unreadable') {
    process.stderr.write(
      `Uyarı: ana dal okunamadı (${main.reason}); var olan hiçbir satır yeniden yazılmaz. ` +
        `\`${FETCH_HINT}\` ile okunur olur.\n` +
        'Warning: the main branch cannot be read; no existing row is rewritten.\n',
    )
  }

  const packages = currentPackages(root)
  const update = updatedLock(readLock(root), main, packages)
  if (!update.ok) {
    for (const p of update.refused) {
      process.stderr.write(
        `${p.id}@${p.version}: içerik değişmiş ama bu sürüm kilitli; packages/${p.id}/package.json ` +
          'içinde sürümü artırın / the content changed but this version is locked; raise the version\n',
      )
    }
    process.exit(1)
  }
  writeFileSync(join(root, LOCK_PATH), update.text)
  process.stdout.write(
    `${LOCK_PATH}: ${packages.map((p) => `${p.id}@${p.version}`).join(', ') || '-'}\n`,
  )
})
