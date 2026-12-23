// The made-up packages of tools/fixtures: parcels, and the tariffs that say what they cost. A table of
// rules with a form its rows are added in, valid from end to end, so that the real catalog takes them.
// The browser tests install the same ones. After a change, write its digest into catalog.lock.json:
// loading the catalog says which one it is.
import { fileURLToPath } from 'node:url'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps, type PackagesDeps } from '../packages/setup.ts'

const MADE_UP = fileURLToPath(
  new URL('../../../../tools/fixtures/made_up_packages', import.meta.url),
)

export const madeUpPackages = (): PackagesDeps => packagesDeps(loadCatalog(MADE_UP))
