// What a request can cost (decision 0019 §2): one thread serves every customer, so nothing in a request may take more
// time than its length. Not measured by a clock: the order of the steps and the form of the expressions are looked at.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LIMITS } from '../../src/index.ts'
import { ROOT } from '../support.ts'
import { recordReader } from '../../src/records/model/reader.ts'
import { create, f, thingWith, told, write } from './made-up.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

const FOLDER = join(ROOT, 'libs', 'engine', 'src', 'records', 'model')

/** The regular expressions written in the folder, without their flags. */
function expressions(): readonly { readonly file: string; readonly source: string }[] {
  return readdirSync(FOLDER).flatMap((file) => {
    const found: string[] = []
    const walk = (node: ts.Node): void => {
      if (ts.isRegularExpressionLiteral(node)) found.push(node.text.replace(/^\/|\/[a-z]*$/gu, ''))
      ts.forEachChild(node, walk)
    }
    const text = readFileSync(join(FOLDER, file), 'utf8')
    walk(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true))
    return found.map((source) => ({ file, source }))
  })
}

/** The alternatives of the outermost level. */
function alternatives(source: string): readonly string[] {
  const parts = ['']
  let [depth, inClass] = [0, false]
  for (let i = 0; i < source.length; i++) {
    const c = source.charAt(i)
    if (c === '\\') {
      parts.push(`${parts.pop() ?? ''}${c}${source.charAt(++i)}`)
      continue
    }
    if (c === '[') inClass = true
    if (c === ']') inClass = false
    if (!inClass && c === '(') depth += 1
    if (!inClass && c === ')') depth -= 1
    if (c === '|' && depth === 0 && !inClass) parts.push('')
    else parts.push(`${parts.pop() ?? ''}${c}`)
  }
  return parts
}

/**
 * Tried again from every character of a run that does not reach the end: a repeat before '$' that may begin anywhere.
 * That is how a text with much white space in the middle once took a second.
 */
const beginsAnywhere = (part: string): boolean =>
  /(?:[+*]|\{\d+,\d*\})\)*\$$/u.test(part) && !/^(?:\^|\(\?<!)/u.test(part)

describe('the expressions of the record model', () => {
  it('none is tried again from every character of a run', () => {
    const all = expressions()
    expect(all.length).toBeGreaterThan(15)
    const slow = all.filter(({ source }) => alternatives(source).some(beginsAnywhere))
    expect(slow).toEqual([])
  })

  it('none repeats a repeat', () => {
    const nested = expressions().filter(({ source }) =>
      /[+*]\)[+*]|[+*]\)\{\d+,/u.test(source.replaceAll(/\[[^\]]*\]/gu, 'x')),
    )
    expect(nested).toEqual([])
  })

  it('the search finds what it is for', () => {
    expect(alternatives('^[ \\n]+|[ \\n]+$').map(beginsAnywhere)).toEqual([false, true])
    expect(beginsAnywhere('(?<![ \\n])[ \\n]+$')).toBe(false)
    expect(alternatives('a|(b|c)[|]\\|').length).toBe(2)
  })
})

describe('the length of a text', () => {
  it.each(['size', 'mark', 'code', 'remark'])('is asked before it is worked on (%s)', (field) => {
    const normal = vi.spyOn(String.prototype, 'normalize')
    const replaced = vi.spyOn(String.prototype, 'replace')
    const long = `a${' '.repeat(40_000)}b`
    expect(told(create({ [field]: long }))).toEqual([`${field}: too_long`])
    expect(normal.mock.contexts.filter((text) => String(text).length > 39_000)).toEqual([])
    expect(replaced.mock.contexts.filter((text) => String(text).length > 39_000)).toEqual([])
  })

  it('a pile of marks on one letter is not put in order', () => {
    const normal = vi.spyOn(String.prototype, 'normalize')
    const pile = `a${'\u0301'.repeat(31)}`
    for (const field of ['size', 'mark', 'remark'])
      expect(told(create({ [field]: pile }))).toEqual([`${field}: invisible_character`])
    expect(normal.mock.contexts.filter((text) => String(text) === pile)).toEqual([])
    expect(told(create({ size: `a${'\u0301'.repeat(30)}` }))).toEqual([])
  })

  it('white space around and inside is still what it was', () => {
    const inside = `a${' '.repeat(300)}b`
    expect(
      told(
        create({ size: `\n  ${inside} \n`, remark: `${' \n'.repeat(400)}x${' \n'.repeat(400)}` }),
      ),
    ).toEqual([])
  })
})

describe('the values that are wrong', () => {
  it('are gone through once, however many fields ask about them', () => {
    // each of these fields asks about a value of the record; none may look through all errors for it
    const when = { required: true, visible_when: { field: 'day', is: null } }
    const names = Array.from({ length: 50 }, (_, i) => `asks_${String(i)}`)
    const model = thingWith(Object.fromEntries(names.map((name) => [name, f('text', when)])))
    const looked = { times: 0 }
    const wrong = Array.from({ length: 200 }, (_, i) => ({
      get path() {
        looked.times += 1
        return `x${String(i)}`
      },
      code: 'unknown_field' as const,
    }))
    const reader = recordReader({
      model,
      data: {},
      links: new Map(),
      isNew: true,
      wrong,
      awaited: null,
    })
    for (const name of names) expect(reader(null)(name)).toBeUndefined()
    expect(looked.times).toBeLessThanOrEqual(2 * wrong.length)
  })
})

describe('the size of a request', () => {
  it('is asked before anything in it is read', () => {
    const { characters, values } = LIMITS.record
    const texts = (n: number, length: number): object =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`x${String(i)}`, 'a'.repeat(length)]))
    const normal = vi.spyOn(String.prototype, 'normalize')
    expect(told(write(texts(10, characters / 10 + 1)))).toEqual([': too_many'])
    expect(told(write({ colours: Array.from({ length: values + 1 }, () => 'red') }))).toEqual([
      ': too_many',
    ])
    expect(normal).not.toHaveBeenCalled()
  })

  it('counts names too, and a deep one ends', () => {
    const { characters } = LIMITS.record
    expect(told(write({ ['a'.repeat(characters + 1)]: 1 }))).toEqual([': too_many'])
    let deep: unknown = 1
    for (let i = 0; i < 100_000; i++) deep = [deep]
    expect(told(write({ mark: deep }))).toEqual([': too_many'])
  })
})
