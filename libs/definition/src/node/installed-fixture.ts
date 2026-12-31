/** Test code only: the definition of a project as it was installed on the 31st of December 2026 (tools/fixtures/). */
import { readFileSync } from 'node:fs'
import type { JsonObject } from '../json/value.ts'

const FILE = new URL('../../../../tools/fixtures/installed/2026-12-31.json', import.meta.url)

export const installedBefore = (): JsonObject =>
  JSON.parse(readFileSync(FILE, 'utf8')) as JsonObject
