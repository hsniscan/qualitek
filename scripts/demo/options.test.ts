// Where the sample records may be written, and that nobody writes them by a slip of the keyboard.
import { describe, expect, it } from 'vitest'
import { demoOptions, DemoRefused } from './options.ts'

const HERE = { nodeEnv: undefined, host: '127.0.0.1' }

describe('what is asked for', () => {
  it('is a project, and only with --yes to write into it', () => {
    expect(demoOptions(['P-1'], HERE)).toEqual({ code: 'P-1', confirmed: false })
    for (const args of [
      ['P-1', '--yes'],
      ['--yes', 'P-1'],
    ])
      expect(demoOptions(args, HERE)).toEqual({ code: 'P-1', confirmed: true })
  })

  it.each([[[]], [['--yes']], [['P-1', 'P-2']], [['P-1', '--force']], [['-y', '--yes']]])(
    '%j is not understood',
    (args) => {
      expect(() => demoOptions(args, HERE)).toThrow('Kullanım')
    },
  )
})

describe('where', () => {
  it.each(['127.0.0.1', 'localhost', '::1'])('a database at %s is on this computer', (host) => {
    expect(demoOptions(['P-1'], { ...HERE, host }).code).toBe('P-1')
  })

  it.each(['db.example.test', '10.0.0.5', '127.0.0.1.example.test', 'localhost.example.test', ''])(
    'one at "%s" is not, whatever is confirmed',
    (host) => {
      expect(() => demoOptions(['P-1', '--yes'], { ...HERE, host })).toThrow(DemoRefused)
    },
  )

  it('nor in production', () => {
    const place = { ...HERE, nodeEnv: 'production' }
    expect(() => demoOptions(['P-1', '--yes'], place)).toThrow(DemoRefused)
  })
})
