// Where a text that does not fit may stand (decision 0034 §4a), on record types that are made up.
import { describe, expect, it } from 'vitest'
import {
  IMPORT_LIMITS,
  mayHoldText,
  readChange,
  rolePathOf,
  textKept,
  textKeyOf,
  textPlace,
  textsOf,
  textToKeep,
  writeChange,
} from '../../src/index.ts'
import { madeUpIds, places } from './change-places.ts'
import { f, thing, thingWith } from './made-up.ts'

const more = thingWith({
  helpers: f('link', { to: 'part', many: true, max: 3, slots: true }),
  others: f('link', { to: 'part', many: true }),
  counted: f('link', { to: 'part', many: true, through: { amount: f('number') } }),
})

describe('a text that does not fit', () => {
  it.each(['code', 'weight', 'day', 'moment', 'sure', 'colour', 'span'])(
    'may stand in %s',
    (path) => {
      expect(textPlace(thing, path)).toEqual({ path, item: null })
      expect(textKeyOf(thing, { path, item: null })).toBe(path)
    },
  )

  it('stands in a place of a link that has places, counted from 0', () => {
    expect(textPlace(more, 'helpers[0]')).toEqual({ path: 'helpers', item: '0' })
    expect(textKeyOf(more, { path: 'helpers', item: '2' })).toBe('helpers[2]')
    for (const path of ['helpers', 'helpers[3]', 'helpers[01]', 'others[0]'])
      expect(mayHoldText(more, path)).toBe(false)
  })

  it('stands once in a list of links, unless each link says something of its own', () => {
    expect(textPlace(more, 'others')).toEqual({ path: 'others', item: null })
    expect(textKeyOf(more, { path: 'others', item: null })).toBe('others')
    expect(mayHoldText(more, 'counted')).toBe(false)
  })

  it('keeps the lines of a list apart, and those of no other field', () => {
    const raw = 'T-1\r\nT-2;\n\nT-3'
    expect(textKept(more, 'others', raw)).toBe('T-1; T-2; T-3')
    expect(textKept(more, 'day', raw)).toBe(textToKeep(raw))
  })

  it('stands nowhere in the number, in whose it is, in a plain text or a file, and in no field there is not', () => {
    for (const { field } of thing.key) expect(mayHoldText(thing, field)).toBe(false)
    for (const path of ['maker', 'remark', 'size', 'picture', 'nothing', '', '$text'])
      expect(mayHoldText(thing, path)).toBe(false)
  })

  it('stands in the field of an item of a group; neither in a table nor beside a link', () => {
    const held: string[] = []
    for (const [name, field] of thing.fields) {
      if (field.type === 'group')
        for (const [item, { fields }] of field.items)
          for (const part of fields.keys()) {
            const place = textPlace(thing, `${item}.${part}`)
            if (place === null) continue
            held.push(part)
            expect(place).toEqual({ path: `${name}.${part}`, item })
            expect(textKeyOf(thing, place)).toBe(`${item}.${part}`)
          }
      const parts =
        field.type === 'table' ? field.columns : field.type === 'link' ? field.through : new Map()
      for (const part of parts.keys())
        expect(mayHoldText(thing, `${name}.${String(part)}`)).toBe(false)
    }
    expect(held.length).toBeGreaterThan(0)
  })

  it('is kept as it is seen, and not when nothing or too much is left of it', () => {
    const { textLength } = IMPORT_LIMITS
    expect(textToKeep('  K-014\r\n K-027\u0000 ')).toBe('K-014  K-027')
    expect(textToKeep('x'.repeat(textLength))).toHaveLength(textLength)
    for (const raw of ['', ' \n', '\u200b', 'x'.repeat(textLength + 1), ' '.repeat(100_000)])
      expect(textToKeep(raw)).toBeNull()
  })

  it('is read from the record, whatever else stands there', () => {
    expect(textsOf({ day: null, $text: { day: 'K-014', weight: 4 } })).toEqual({ day: 'K-014' })
    for (const data of [{}, { $text: null }, { $text: ['a'] }]) expect(textsOf(data)).toEqual({})
  })
})

it('a change is asked of a role by its path as it stands, that of a text without its mark', () => {
  for (const [place] of places(madeUpIds())) {
    const columns = writeChange(place)
    expect(rolePathOf(columns)).toBe(columns.path)
    expect(readChange(columns)).toEqual(place)
  }
  expect(rolePathOf({ path: '@text.sides.day' })).toBe('sides.day')
})
