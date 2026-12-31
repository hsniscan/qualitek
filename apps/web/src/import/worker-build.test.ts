// @vitest-environment node
import { join } from 'node:path'
import { build, type Rolldown } from 'vite'
import { expect, it } from 'vitest'

// The rows are in one Worker, and the reader in another that is started from it: both have to be files of the build.
it('is built as two Workers, with the reader and its licences in the inner one', async () => {
  const result = (await build({
    ...{ configFile: false, logLevel: 'silent' },
    build: {
      write: false,
      rolldownOptions: {
        input: join(import.meta.dirname, 'work-port.ts'),
        preserveEntrySignatures: 'strict',
      },
    },
  })) as Rolldown.RolldownOutput
  const files = result.output.map((item) => {
    if (item.type === 'chunk') return item.code
    return typeof item.source === 'string' ? item.source : new TextDecoder().decode(item.source)
  })
  const readers = files.filter((text) => text.includes('Unclosed root tag'))
  expect(readers.length).toBeGreaterThan(0)
  for (const text of readers) expect(text).toContain('https://blueoakcouncil.org/license/1.0.0')
  const holders = files.filter(
    (text) => text.includes('no file is open') && !readers.includes(text),
  )
  expect(holders.length).toBeGreaterThan(0)
  for (const text of holders) expect(text).toMatch(/new Worker\(/)
}, 60_000)
