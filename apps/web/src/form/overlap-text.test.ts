import { describe, expect, it } from 'vitest'
import type { Locale } from '../messages.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import { readDraft } from './draft.ts'
import { overlapText } from './overlap-text.ts'
import type { Draft, FormDefinition, OtherRow } from './types.ts'

// What is said of the rows a new one can meet (decision 0023, section 2). Which two can is the engine's to
// say (overlap.test.ts there); here is what is made of it.

const row = (key: string | null, values: OtherRow['values'] = {}): OtherRow => ({
  ...{ id: `id of ${String(key)}`, key, values },
})
const say = (
  draft: Draft,
  others: readonly OtherRow[],
  {
    form = TARIFF,
    locale = 'tr',
  }: { readonly form?: FormDefinition; readonly locale?: Locale } = {},
): string | null =>
  overlapText(form, { draft, read: readDraft(form, draft, locale), others }, locale)
const BOXES: Draft = { shapes: ['box'] }
const HIGHEST = ' Böyle bir kayıtta her değerin yükseği geçer.'

describe('the rows a new one can meet', () => {
  it('are named in the order of their numbers; the others are not', () => {
    const others = [
      row('T-10', { shapes: ['box', 'tube'] }),
      row('T-3', { shapes: ['tube'] }),
      row('T-2', {}),
    ]
    expect(say(BOXES, others)).toBe(`T-2 ve T-10 ile ortak kayıtlar olabilir.${HIGHEST}`)
    expect(say(BOXES, others, { locale: 'en' })).toBe(
      'Some records may also fit T-2 and T-10. On such a record the higher of each value counts.',
    )
  })

  it('beyond five are counted, and so are those without a number', () => {
    const many = Array.from({ length: 8 }, (_, n) => row(`T-${String(n + 1)}`))
    expect(say(BOXES, many)).toContain('T-1, T-2, T-3, T-4, T-5 ve 3 satır ile')
    expect(say(BOXES, [row(null)])).toContain('1 satır ile ortak')
    const inEnglish = (n: number): string | null => say(BOXES, many.slice(0, n), { locale: 'en' })
    expect(inEnglish(6)).toContain('T-5, and 1 row.')
    expect(inEnglish(7)).toContain('T-5, and 2 rows.')
  })

  it('are none, or nothing is said of them', () => {
    expect(say(BOXES, [])).toBeNull()
    expect(say(BOXES, [row('T-1', { shapes: ['tube'] })])).toBeNull()
    // an empty window fits everything, and nobody has written that
    expect(say({}, [row('T-1')])).toBeNull()
  })

  it('wait until what is typed can be read', () => {
    expect(say({ width_min: '2x' }, [row('T-1')])).toBeNull()
    expect(say({ width_min: '6', width_max: '2' }, [row('T-1')])).toBeNull()
    expect(say({ width_min: '2', width_max: '6' }, [row('T-1')])).not.toBeNull()
  })

  it('are met by one of several rules; what counts then is said only where it is said of all', () => {
    const [lookup] = TARIFF.lookups
    if (lookup === undefined) throw new Error('no lookup')
    const byShape = { match: [{ in: 'shapes' }], highest: false }
    const form: FormDefinition = { ...TARIFF, lookups: [lookup, byShape] }
    const other = row('T-1', { shapes: ['box'], width_min: 9 })
    const draft: Draft = { ...BOXES, width_max: '2' }
    expect(say(draft, [other])).toBeNull()
    expect(say(draft, [other], { form })).toBe('T-1 ile ortak kayıtlar olabilir.')
    expect(say(draft, [other], { form: { ...TARIFF, lookups: [] } })).toBeNull()
  })
})
