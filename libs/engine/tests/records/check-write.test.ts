// What a request writes into a record (decision 0019 §2): required fields, defaults, groups, what is asked of the
// rights and of the database, and that a field nobody shows is a field that is not there.
import { describe, expect, it } from 'vitest'
import { compileRecords, FIELD_CODES, LIMITS, settleWrite } from '../../src/index.ts'
import type { CheckedWrite } from '../../src/index.ts'
import { answered, create, f, id, told, thingWith, thingWithTrue } from './made-up.ts'
import { modelOf, RECORDS, update, valuesOf, write } from './made-up.ts'
import { change } from '../support.ts'

describe('a new record', () => {
  it('stores what it is given and the defaults of what it is not', () => {
    const values = valuesOf(create({ weight: 5, day: null }))
    expect(values.data).toStrictEqual({ mark: 'M1', weight: 5, sure: false, size: 'medium' })
    expect(values.filled).toEqual([{ path: 'sure' }, { path: 'size' }])
    // the rights are asked about what the person wrote, also about what is empty, never about a default
    expect(values.asked).toStrictEqual({ mark: 'M1', weight: 5, day: null })
  })

  it('a default is not written over "no value"', () => {
    for (const size of [null, '', ' ']) {
      const values = valuesOf(create({ size }))
      expect(values.data).not.toHaveProperty('size')
      expect(values.filled).toEqual([{ path: 'sure' }])
    }
  })

  it('needs its required fields', () => {
    expect(told(write({}))).toEqual(['mark: required'])
    expect(told(write({ mark: ' ' }))).toEqual(['mark: required'])
    expect(told(write({ mark: null }))).toEqual(['mark: required'])
    // a wrong value is told as that, not as a missing one
    expect(told(write({ mark: 5 }))).toEqual(['mark: wrong_type'])
  })

  it('a required field is only asked for when its condition holds', () => {
    expect(told(create({ sure: true }))).toEqual(['reason: required'])
    expect(told(create({ sure: true, reason: 'r' }))).toEqual([])
    // the condition may hang on a default, and a value whose condition does not hold is stored
    const model = thingWith({ sure: f('boolean', { default: true }) })
    expect(told(create({}, { model }))).toEqual(['reason: required'])
    expect(valuesOf(create({ reason: 'r' })).data['reason']).toBe('r')
  })

  it('is not asked for when nobody can tell: a value worked out later, or one that is wrong', () => {
    expect(told(create({ weight: 50 }))).toEqual([])
    expect(told(create({ sure: 'yes' }))).toEqual(['sure: wrong_type'])
    // the wrong value is not taken for none, which would ask for the field
    const when = (field: string): object => ({ required: true, visible_when: { field, is: null } })
    const model = thingWith({ code: f('text', when('day')), remark: f('text', when('left.heat')) })
    const wrong = { day: 'x', ends: { left: { heat: 5 } } }
    expect(told(create(wrong, { model }))).toEqual([
      'day: invalid_date',
      'ends.heat[left]: wrong_type',
    ])
    expect(told(create({}, { model })).sort()).toEqual(['code: required', 'remark: required'])
  })

  it('a missing file is a warning, one that is sent an error', () => {
    const model = thingWith({ picture: f('photo', { required: true }) })
    expect(valuesOf(create({}, { model })).missingFiles).toEqual(['picture'])
    expect(valuesOf(create({ picture: null }, { model })).missingFiles).toEqual(['picture'])
    expect(told(create({ picture: id(1) }, { model }))).toEqual(['picture: not_supported'])
    const now = { data: { mark: 'M1' } }
    expect(valuesOf(update({ picture: null }, now, { model })).missingFiles).toEqual([])
  })
})

describe('a record that is there', () => {
  it('says only what changes', () => {
    const data = { mark: 'M1', weight: 5, colours: ['red', 'blue'], span: { from: 1, to: 2 } }
    const same = { weight: 5, colours: ['red', 'blue'], span: { to: 2, from: 1 }, size: null }
    const values = valuesOf(update({ ...same, day: '2026-01-01' }, { data }))
    expect(values.data).toStrictEqual({ day: '2026-01-01' })
    // the rights are asked about all of it: nothing says which value stood there
    expect(Object.keys(values.asked).sort()).toEqual(['colours', 'day', 'size', 'span', 'weight'])
    expect(valuesOf(update({ colours: ['blue', 'red'] }, { data })).data).toEqual({
      colours: ['blue', 'red'],
    })
  })

  it('gets no default, and is only refused for the required field it empties', () => {
    const data = { sure: true }
    expect(valuesOf(update({ weight: 1 }, { data })).data).toStrictEqual({ weight: 1 })
    expect(told(update({ mark: null }, { data }))).toEqual(['mark: required'])
    expect(told(update({ reason: '' }, { data }))).toEqual(['reason: required'])
    expect(told(update({ reason: '', sure: false }, { data }))).toEqual([])
  })

  it('a value of a field the definition no longer has stays', () => {
    const data = { mark: 'M1', gone: 'x', ends: { left: { gone: 1 }, away: { heat: 'h' } } }
    expect(valuesOf(update({ ends: { left: { heat: 'a' } } }, { data })).data).toStrictEqual({
      ends: { left: { gone: 1, heat: 'a' }, away: { heat: 'h' } },
    })
  })
})

describe('a group', () => {
  const data = { mark: 'M1', ends: { left: { heat: 'a', only_left: 1 }, right: { heat: 'b' } } }

  it('is written whole, with what the request leaves out as it was', () => {
    const values = valuesOf(update({ ends: { left: { heat: 'c' } } }, { data }))
    expect(values.data).toStrictEqual({
      ends: { left: { heat: 'c', only_left: 1 }, right: { heat: 'b' } },
    })
    expect(values.asked).toStrictEqual({ 'ends.heat': 'c' })
  })

  it('an item without a value is gone, and so is a group without an item', () => {
    expect(valuesOf(update({ ends: { right: { heat: null } } }, { data })).data).toStrictEqual({
      ends: { left: { heat: 'a', only_left: 1 } },
    })
    const all = { left: { heat: '', only_left: null }, right: { heat: null } }
    expect(valuesOf(update({ ends: all }, { data })).data).toStrictEqual({ ends: null })
    expect(valuesOf(create({ ends: { left: { heat: null } } })).data).not.toHaveProperty('ends')
  })

  it('refuses an item or a field it does not have, and says where', () => {
    const wrong = { left: { heat: 5, cold: 1 }, right: { only_left: 1 }, top: { heat: 'a' } }
    expect(told(create({ ends: wrong })).sort()).toEqual([
      'ends.cold[left]: unknown_field',
      'ends.heat[left]: wrong_type',
      'ends.only_left[right]: unknown_field',
      'ends[top]: unknown_field',
    ])
  })

  it('an option out of use begins no item, and an item that has values keeps it', () => {
    const at = ['record_types', 'thing', 'field_groups', 'ends', 'repeat_over']
    const model = modelOf('thing', compileRecords(change(RECORDS, { at, set: 'colours' })))
    const ends = { old: { heat: 'b' } }
    expect(told(create({ ends }, { model }))).toEqual(['ends[old]: inactive_option'])
    expect(told(update({ ends }, { data: { ends: { red: {} } } }, { model }))).toEqual([
      'ends[old]: inactive_option',
    ])
    const standing = { data: { mark: 'M1', ends: { old: { heat: 'a' } } } }
    expect(valuesOf(update({ ends }, standing, { model })).data).toEqual({ ends })
    // and nothing is asked of an item a new record cannot have
    const needs = change(
      RECORDS,
      { at, set: 'colours' },
      { at: [...at.slice(0, -1), 'fields', 'heat', 'required'], set: true },
    )
    const all = modelOf('thing', compileRecords(needs))
    expect(told(create({}, { model: all })).sort()).toEqual([
      ...['ends.heat[blue]: required', 'ends.heat[red]: required'],
    ])
  })

  it('is not emptied by one word: that would take what the person does not see', () => {
    for (const ends of [null, '', [], 5])
      expect(told(create({ ends }))).toEqual(['ends: wrong_type'])
    expect(told(update({ ends: { left: null } }, { data }))).toEqual(['ends[left]: wrong_type'])
    expect(valuesOf(update({ ends: {} }, { data })).data).toStrictEqual({})
  })

  it('a condition with a bare name asks the same item', () => {
    const model = thingWithTrue('field_groups', 'ends', 'fields', 'why', 'required')
    const ends = { left: { heat: 'bad' }, right: { heat: 'good' } }
    expect(told(create({ ends }, { model }))).toEqual(['ends.why[left]: required'])
    const now = {
      data: { mark: 'M1', ends: { right: { heat: 'bad', why: 'w' }, left: { why: 'w' } } },
    }
    expect(told(update({ ends: { right: { why: null } } }, now, { model }))).toEqual([
      'ends.why[right]: required',
    ])
    expect(told(update({ ends: { left: { why: null } } }, now, { model }))).toEqual([])
  })
})

describe('a field nobody writes, knows or shows', () => {
  it('tells what the engine writes from what nobody can write yet', () => {
    const engine = { counted: 1, thing_seq: 'T-001', created_at: null, id: id(1) }
    expect(told(create(engine)).sort()).toEqual([
      ...['counted: field_read_only', 'created_at: field_read_only', 'id: field_read_only'],
      'thing_seq: field_read_only',
    ])
    expect(told(create({ plan: 'x' }))).toEqual(['plan: not_supported'])
  })

  it('a name that could not be one of a field is not repeated', () => {
    const odd = JSON.parse('{"__proto__":1,"A B":1,"constructor":1,"nope":1}') as object
    expect(told(create(odd)).sort()).toEqual([
      ...['?: unknown_field', '?: unknown_field'],
      ...['constructor: unknown_field', 'nope: unknown_field'],
    ])
    expect(told(create({ ends: JSON.parse('{"__proto__":{"heat":"a"}}') as object }))).toEqual([
      'ends[?]: unknown_field',
    ])
  })

  it('a hidden field answers like one that is not there, whatever is wrong with its value', () => {
    const hidden = ['weight', 'counted', 'plan', 'twin', 'readings', 'ends', 'crew.hours']
    const sees = (path: string): boolean => !hidden.includes(path)
    for (const name of hidden.slice(0, 6))
      for (const raw of [null, 5, 'x', { id: 'x' }, {}])
        expect(told(create({ [name]: raw }, { sees })), name).toEqual([`${name}: unknown_field`])
    const part = (path: string): boolean => path !== 'ends.heat'
    expect(told(create({ ends: { left: { heat: 5 } } }, { sees: part }))).toEqual([
      'ends.heat[left]: unknown_field',
    ])
    const crew = (through: object): object => ({ crew: { add: [{ id: id(1), through }] } })
    const unknown = told(create(crew({ nope: 1 })))
    expect(told(create(crew({ hours: 'x' }), { sees }))).toContain(unknown[0])
  })
})

describe('the request itself', () => {
  it('is an object', () => {
    for (const raw of [null, [], 'a', 5, undefined])
      expect(told(write(raw))).toEqual([': wrong_type'])
  })

  it('tells at most fifty errors, each with a known code', () => {
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`x${String(i)}`, i]))
    const errors = told(create(many))
    expect(errors).toHaveLength(LIMITS.errors)
    expect(errors.every((e) => FIELD_CODES.some((code) => e.endsWith(`: ${code}`)))).toBe(true)
  })

  it('counts the values it carries', () => {
    const values = {
      weight: 1,
      ends: { left: { heat: 'a', only_left: 2 } },
      colours: ['red', 'blue'],
    }
    expect(valuesOf(create(values)).count).toBe(6)
  })

  it('is not checked for a type that cannot be written', () => {
    const model = thingWith({ code: f('text', { pattern: '(' }) })
    expect(() => create({}, { model })).toThrow('cannot be written')
  })
})

describe('what the database is asked', () => {
  it('about every party, person and record that is new on the record', () => {
    const values = { maker: id(1), by: id(2), twin: { id: id(3) }, crew: { add: [] } }
    expect(valuesOf(create(values)).questions).toMatchObject([
      { of: 'party', id: id(1), place: { path: 'maker' } },
      { of: 'user', id: id(2), roles: ['boss'], place: { path: 'by' } },
      { of: 'link', type: 'thing', id: id(3), place: { path: 'twin' } },
    ])
    const data = { mark: 'M1', maker: id(1), by: id(2) }
    expect(valuesOf(update({ maker: id(1), by: id(2) }, { data })).questions).toEqual([])
  })
})

describe('the party a record must have', () => {
  const model = thingWith({ maker: f('party', { required: true }) })
  const settled = (checked: CheckedWrite, owner: string | null): string[] => {
    if (!checked.ok) throw new Error(told(checked).join())
    return told(
      settleWrite(
        checked.open,
        answered(owner, () => true),
      ),
    )
  }

  it('may come from the rights; only then it is missing', () => {
    const checked = create({}, { model })
    expect(settled(checked, null)).toEqual(['maker: required'])
    const values = valuesOf(checked, id(1))
    expect(values.data['maker']).toBe(id(1))
    expect(values.filled).toContainEqual({ path: 'maker' })
    expect(values.asked).not.toHaveProperty('maker')
    const sees = (path: string): boolean => path !== 'maker'
    expect(settled(create({}, { model, sees }), null)).toEqual([': closed_to_you'])
  })

  it('is left alone when the request names it, and when the record need not have one', () => {
    const given = valuesOf(create({ maker: id(2) }, { model }), id(1))
    expect(given.data['maker']).toBe(id(2))
    expect(given.filled).not.toContainEqual({ path: 'maker' })
    expect(valuesOf(create({})).data).not.toHaveProperty('maker')
    expect(valuesOf(create({}), id(1)).data['maker']).toBe(id(1))
    expect(valuesOf(create({ maker: null }), id(1)).data['maker']).toBe(id(1))
    expect(valuesOf(update({ weight: 1 }), id(1)).data).toEqual({ weight: 1 })
  })

  it('is not missing where it is not asked for', () => {
    const when = { required: true, visible_when: { field: 'sure', is: true } }
    const asked = thingWith({ maker: f('party', when) })
    expect(settled(create({}, { model: asked }), null)).toEqual([])
    const sure = { sure: true, reason: 'r' }
    expect(settled(create(sure, { model: asked }), null)).toEqual(['maker: required'])
  })

  it('cannot be taken away afterwards', () => {
    const now = { data: { mark: 'M1', maker: id(1) } }
    expect(told(update({ maker: null }, now, { model }))).toEqual(['maker: required'])
  })
})
