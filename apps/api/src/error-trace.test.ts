// What may be logged about an unexpected error of our own code: never a value, only words and places.
import { describe, expect, it } from 'vitest'
import { traceOf } from './error-trace.ts'

describe('traceOf', () => {
  it.each([
    [`Unexpected token 'g', "{"gizli": 1}" is not valid JSON`],
    ['unknown package ids: `gizli`'],
    ["Cannot read properties of undefined (reading 'gizli')"],
    ['Invalid regular expression: /gizli/: Unterminated group'],
    ['bad value: {"a": gizli}'],
    ['bad list: [gizli, 2]'],
    ['unknown names: gizli, x'],
    [`it's 'gizli' and "gizli`],
    ['gizli@example.test not found'],
    ['row 12 gizli'],
    ['failed\n    at gizli 12:30:45'],
    ['failed\n    at gizli (gizli.ts:1:2)'],
  ])('takes the values out of %j', (message) => {
    expect(JSON.stringify(traceOf(new Error(message)))).not.toContain('gizli')
  })

  it('keeps the plain words, shortened, and the first places in the code without folders', () => {
    const trace = traceOf(new RangeError(`Maximum call stack size exceeded ${'x'.repeat(500)}`))
    expect(trace.message).toMatch(/^Maximum call stack size exceeded/)
    expect(trace.message.length).toBeLessThanOrEqual(200)
    expect(trace.at[0]).toMatch(/error-trace\.test\.ts:\d+:\d+/)
    expect(trace.at.length).toBeLessThanOrEqual(5)
    expect(trace.at.join(' ')).not.toMatch(/[\\/]/)
  })

  it('names no folder, also when its name has brackets, and keeps the function', () => {
    const error = new Error('failed')
    error.stack = [
      'Error: failed',
      '    at run (C:\\Program Files (x86)\\gizli\\one.ts:1:2)',
      '    at C:\\Program Files (x86)\\gizli\\two.ts:3:4',
      '    at async Object.go [as run] (file:///srv/gizli (1)/three.ts:5:6)',
      '    at new Thing (/srv/gizli/four.ts:7:8)',
    ].join('\n')
    expect(traceOf(error).at).toEqual([
      'run one.ts:1:2',
      'two.ts:3:4',
      'async Object.go [as run] three.ts:5:6',
      'new Thing four.ts:7:8',
    ])
  })

  it('takes nothing from a stack that holds another message than the error now has', () => {
    const error = new Error('failed\n    at gizli (gizli.ts:1:2)')
    error.message = 'other'
    expect(JSON.stringify(traceOf(error))).not.toContain('gizli')
  })

  it('stays quick on a huge line', () => {
    const error = new Error('failed')
    error.stack = `Error: failed\n    at ${' ('.repeat(200_000)}`
    const start = performance.now()
    expect(traceOf(error).at).toEqual([])
    expect(performance.now() - start).toBeLessThan(500)
  })

  it('something thrown that is not an error has no trace', () => {
    expect(traceOf('gizli')).toEqual({ message: '', at: [] })
  })
})
