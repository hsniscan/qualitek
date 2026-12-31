// @vitest-environment node
import { join } from 'node:path'
import { build, type Rolldown } from 'vite'
import { beforeAll, describe, expect, it } from 'vitest'

// The Worker as a browser gets it. Until a screen opens it, the build of the site has neither part.

let entry = ''
let worker = ''

beforeAll(async () => {
  const result = (await build({
    root: join(import.meta.dirname, '../../..'),
    logLevel: 'silent',
    build: {
      write: false,
      rolldownOptions: {
        input: join(import.meta.dirname, 'client.ts'),
        preserveEntrySignatures: 'strict',
      },
    },
  })) as Rolldown.RolldownOutput
  for (const item of result.output) {
    if (item.type === 'chunk') entry += item.code
    else if (/worker.*\.js$/.test(item.fileName)) {
      worker +=
        typeof item.source === 'string' ? item.source : new TextDecoder().decode(item.source)
    }
  }
}, 60_000)

describe('the Worker in the build', () => {
  it('is a file of its own: the page carries neither the parser nor the unpacker', () => {
    expect(worker).toContain('Unclosed root tag')
    expect(entry).toMatch(/new Worker\(/)
    expect(entry).not.toContain('Unclosed root tag')
    expect(entry.length).toBeLessThan(5000)
  })

  it('carries the licences of what is inside', () => {
    expect(worker).toContain('https://blueoakcouncil.org/license/1.0.0')
    expect(worker).toContain('Permission is hereby granted, free of charge')
  })
})
