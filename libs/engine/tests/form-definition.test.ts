// What a person is given of the form a record is added in (decision 0023 §3).
import { describe, expect, it } from 'vitest'
import { sentenceOf } from '../src/index.ts'
import type { FormDefinition } from '../src/index.ts'
import { BASE, clerk, formOf, given, PRICE_FORM, PRICE_RULE, RECORDS } from './form-fixture.ts'
import { change, role } from './support.ts'
import { named, OWNER } from './view-fixture.ts'

const fieldsOf = ({ sections }: FormDefinition): readonly string[] =>
  sections.flatMap(({ fields }) =>
    fields.map(({ path, item }) => (item === undefined ? path : `${path}[${item}]`)),
  )
const fieldAt = (
  form: FormDefinition,
  path: string,
): FormDefinition['sections'][0]['fields'][0] => {
  const found = form.sections.flatMap(({ fields }) => fields).find((one) => one.path === path)
  if (found === undefined) throw new Error(`no field ${path}`)
  return found
}
const set = (at: (string | number)[], value: unknown): ReturnType<typeof change> =>
  change(BASE, { at, set: value })
const priceField = (name: string, ...more: string[]): string[] => [
  ...['record_types', 'price', 'fields', name],
  ...more,
]

describe('the form of a kind of record', () => {
  it('has its names, sections and fields as the definition writes them', () => {
    const form = given(BASE)
    expect(form).toMatchObject({
      ...{ recordType: 'price', recordLabel: named('price') },
      ...{ label: named('add price'), description: named('about price') },
    })
    expect(form.sections.map(({ label, folded }) => [label, folded])).toEqual([
      [named('which'), undefined],
      [named('how much'), undefined],
      [named('more ways'), true],
      [named('remarks'), true],
    ])
    expect(fieldsOf(form)).toEqual([
      ...['shapes', 'width_min', 'width_max', 'zone'],
      ...['flat', 'rates.percent[road]', 'rates.percent[air]', 'rates.percent[sea]'],
      ...['note', 'code'],
    ])
  })

  it('is plain JSON', () => {
    const form = given(BASE)
    expect(JSON.parse(JSON.stringify(form))).toEqual(form)
  })

  it('says of each field what the check of the server asks of its value', () => {
    const form = given(BASE)
    expect(fieldAt(form, 'width_min')).toEqual({
      ...{ path: 'width_min', label: named('width_min') },
      rule: { type: 'number', required: false, unit: 'in', min: 0, decimals: 2 },
    })
    expect(fieldAt(form, 'flat')).toEqual({
      ...{ path: 'flat', label: named('flat'), help: named('flat help') },
      rule: { type: 'number', required: false, unit: '%', min: 0, max: 100 },
    })
    expect(fieldAt(form, 'note').rule).toEqual({ type: 'long_text', required: false, max: 10_000 })
    expect(fieldAt(form, 'code').rule).toMatchObject({ type: 'text', pattern: '^[A-Z]+$' })
    const { rule, emptyLabel } = fieldAt(form, 'shapes')
    expect(emptyLabel).toEqual(named('all'))
    expect(rule).toEqual({
      ...{ type: 'choice', required: false, many: true },
      options: [
        { id: 'box', label: named('box'), active: true, short: named('box short') },
        { id: 'tube', label: named('tube'), active: true, short: named('tube short') },
        { id: 'crate', label: named('crate'), active: false, short: named('crate short') },
      ],
    })
  })

  it('names a field of a group by the item, and by both where the group has more', () => {
    expect(fieldAt(given(BASE), 'rates.percent').label).toEqual(named('road short'))
    const more = change(
      BASE,
      {
        at: ['record_types', 'price', 'field_groups', 'rates', 'fields', 'least'],
        set: { type: 'number', label: named('least') },
      },
      { at: ['views', 'price_form', 'sections', 1, 'fields'], set: ['group:rates'] },
      { at: ['views', 'price_form', 'sections', 2], remove: true },
    )
    expect(fieldAt(given(more), 'rates.least').label).toEqual({
      ...{ tr: 'road tr, least tr', en: 'road en, least en' },
    })
    // an item out of use is not offered
    expect(fieldsOf(given(more)).filter((path) => path.includes('mule'))).toEqual([])
  })

  it('has the two checks of the window and the comparison from the rule alone', () => {
    const form = given(BASE)
    expect(form.ranges).toEqual([{ label: named('width'), from: 'width_min', to: 'width_max' }])
    expect(form.oneOf).toEqual(['rates.percent', 'flat'])
    expect(form.lookups).toEqual([
      {
        match: [{ in: 'shapes' }, { from: 'width_min', to: 'width_max' }, { same: 'zone' }],
        highest: true,
      },
    ])
    expect(given(change(BASE, { at: ['rules'], set: [] }))).toMatchObject({
      ...{ ranges: [], oneOf: [], lookups: [] },
    })
  })

  it('has the sentence, which says the record after its way through JSON', () => {
    const { sentence } = JSON.parse(JSON.stringify(given(BASE))) as FormDefinition
    if (sentence === null) throw new Error('no sentence')
    const data = { shapes: ['tube', 'box'], width_min: 0.75, rates: { air: { percent: 10 } } }
    expect(sentenceOf(sentence, data, { lang: 'en', sees: () => true })).toBe(
      'for box short en and tube short en en, 3/4 up en: air short en 10 en',
    )
  })

  it('leaves out what no window writes: another record, a value that is worked out', () => {
    const fields = ['flat', 'total', 'price_no', 'doc.title', 'doc']
    const form = given(set(['views', 'price_form', 'sections'], [{ fields }]))
    expect(fieldsOf(form)).toEqual(['flat', 'doc'])
    expect(fieldAt(form, 'doc').rule).toEqual({ type: 'link', required: false })
    expect(form.sections[0]).not.toHaveProperty('label')
  })

  it('has a section under the name of another module for the fields it adds', () => {
    const more = change(
      BASE,
      {
        at: priceField('site_code'),
        set: { type: 'text', label: named('site_code'), module: 'site' },
      },
      {
        at: ['views', 'price_form', 'extensions'],
        set: [{ module: 'site', fields: ['site_code'] }],
      },
      { at: ['modules', 'site', 'label'], set: named('site') },
    )
    expect(given(more).sections.at(-1)).toMatchObject({
      label: named('site'),
      fields: [{ path: 'site_code' }],
    })
  })
})

describe('there is no form', () => {
  it('for whoever may not open such a record', () => {
    expect(formOf(BASE, ['looker'])).toBeNull()
    expect(formOf(BASE, ['reader'])).toBeNull()
    expect(formOf(BASE, [], OWNER)).toBeNull()
    expect(formOf(BASE, ['clerk'], { isMember: false })).toBeNull()
  })

  it('without the module it belongs to', () => {
    expect(formOf(set(['views', 'price_form', 'module'], 'site'))).not.toBeNull()
    const closed = clerk({ modules: ['jobs', 'papers'] })
    expect(
      formOf(change(BASE, { at: ['views', 'price_form', 'module'], set: 'site' }, closed)),
    ).toBeNull()
  })

  it('where the definition has none, or a step of a workflow fills it in', () => {
    expect(formOf(change(BASE, { at: ['views', 'price_form'], remove: true }))).toBeNull()
    const flow = { record_type: 'price', module: 'jobs', steps: [{ id: 's', form: 'price_form' }] }
    expect(formOf(set(['workflows', 'price_flow'], { ...flow, label: named('flow') }))).toBeNull()
  })

  it('when the type cannot be written', () => {
    expect(formOf(set(priceField('code', 'pattern'), '('))).toBeNull()
  })

  it.each<[string, object]>([
    ['a field', { required: true }],
    ['a field with a text', { required: true, type: 'text' }],
  ])('when a new record needs %s it does not ask for', (_name, more) => {
    const needed = { type: 'number', label: named('needed'), ...more }
    expect(formOf(set(priceField('needed'), needed))).toBeNull()
  })

  it.each<[string, object]>([
    ['one the engine fills in', { required: true, default: 5 }],
    [
      'one that is asked for on a condition',
      {
        ...{ required: true, visible_when: { field: 'flat', gt: 1 } },
      },
    ],
    ['a file, which cannot be sent yet', { required: true, type: 'file' }],
  ])('but %s is no reason', (_name, more) => {
    const needed = { type: 'number', label: named('needed'), ...more }
    expect(formOf(set(priceField('needed'), needed))).not.toBeNull()
  })
})

it('of two forms it is the first by id, whatever the order they are kept in', () => {
  const other = { ...PRICE_FORM, label: named('other') }
  expect(given(set(['views', 'a_price_form'], other)).label).toEqual(named('other'))
  expect(given(set(['views', 'z_price_form'], other)).label).toEqual(named('add price'))
})

it('a needed field is needed in the window, but not when the engine fills it in', () => {
  expect(fieldAt(given(set(priceField('flat', 'required'), true)), 'flat').rule.required).toBe(true)
  const filled = change(
    BASE,
    { at: priceField('flat', 'required'), set: true },
    { at: priceField('flat', 'default'), set: 10 },
  )
  expect(fieldAt(given(filled), 'flat').rule.required).toBe(false)
})

it('a role that opens records of its own party alone is not asked whose it is', () => {
  const owned = change(
    BASE,
    { at: priceField('holder'), set: { type: 'party', label: named('holder'), required: true } },
    { at: ['record_types', 'price', 'party_field'], set: 'holder' },
  )
  expect(formOf(owned)).toBeNull()
  const own = change(owned, {
    at: ['roles', 'clerk'],
    set: role({ records: RECORDS, party_scope: 'own' }),
  })
  expect(formOf(own)).not.toBeNull()
})

it('two rules that look rows up the same way are said once', () => {
  const second = { ...PRICE_RULE, id: 'second' }
  const twice = given(set(['rules'], [PRICE_RULE, second]))
  expect(twice.lookups).toHaveLength(1)
  expect(twice.ranges).toHaveLength(1)
})
