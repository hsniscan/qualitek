/** The ready packages as a project has them that was installed on the 23rd of December 2026. */
import type { JsonObject } from '@qualitek/definition'
import { composeFixture } from '@qualitek/definition/testing'
import type { PackageFiles } from '@qualitek/definition/testing'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, ROOT } from '../support.ts'

export const EARLY = ((): JsonObject => {
  const folder = ['apps', 'api', 'src', 'test-support', 'published', 'piping-1.3.0']
  const files = (...path: string[]): Record<string, unknown> =>
    Object.fromEntries(
      readdirSync(join(ROOT, ...path)).map((name) => [name, readJson(...path, name)]),
    )
  const packages = {
    ...{ core: files('packages', 'core'), welding: files('packages', 'welding') },
    piping: files(...folder),
  } as unknown as PackageFiles
  return composeFixture(packages, ['core', 'welding', 'piping'])
})()
