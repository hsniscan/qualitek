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

  it('something thrown that is not an error has no trace', () => {
    expect(traceOf('gizli')).toEqual({ message: '', at: [] })
  })
})
