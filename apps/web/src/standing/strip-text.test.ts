import { describe, expect, it } from 'vitest'
import { translator, type Locale } from '../messages.ts'
import { named } from '../test/fixtures.ts'
import type { Counted, RunSeen } from './standing-run.ts'
import { stripOf } from './strip-text.ts'

// The sentences over a table of rules (decision 0030, section 5).

const EMPTY: RunSeen = {
  ...{ counted: { is: 'none' }, work: null, stuck: null, applied: null, told: null },
}
const said = (
  seen: Partial<RunSeen>,
  locale: Locale = 'tr',
  appliesTo = [named('Lift')],
): readonly [string, string | undefined] | null => {
  const context = { t: translator(locale), locale, appliesTo }
  const strip = stripOf(context, { ...EMPTY, ...seen })
  if (strip === null) return null
  const text = strip.sentences
    .map(({ before, strong = '', after = '' }) => `${before}${strong}${after}`)
    .join(' ')
  return [text, strip.press?.label]
}
const will = (...types: readonly (readonly [string, number, number])[]): Counted => ({
  ...{ is: 'will', seen: 's' },
  types: types.map(([type, changes, kept]) => ({ type, changes, kept })),
})

describe('the strip', () => {
  it('is not there when nothing would change', () => {
    expect(said({})).toBeNull()
  })

  it('says how many of what, and how many typed by hand stay', () => {
    expect(said({ counted: will(['lift', 340, 12]) })).toEqual([
      'Bu kurallara göre 340 kayıt değişecek (Lift). Elle yazılmış 12 kayda dokunulmaz.',
      'Uygula',
    ])
    expect(said({ counted: will(['lift', 1, 0]) }, 'en')).toEqual([
      'By these rules 1 record will change (Lift (en)).',
      'Apply',
    ])
  })

  it('names two types only when both of them change: which is which the names do not say', () => {
    const both = [named('Lift'), named('Door')]
    expect(said({ counted: will(['lift', 9340, 1], ['door', 2, 1]) }, 'tr', both)?.[0]).toBe(
      'Bu kurallara göre 9.342 kayıt değişecek (Lift, Door). Elle yazılmış 2 kayda dokunulmaz.',
    )
    for (const counted of [will(['lift', 0, 0], ['door', 2, 0]), will(['door', 2, 0])])
      expect(said({ counted }, 'tr', both)?.[0]).toBe('Bu kurallara göre 2 kayıt değişecek.')
  })

  it('says that too many would change, with nothing to press', () => {
    expect(said({ counted: { is: 'too_many' } })).toEqual([
      '10.000’den çok kayıt değişecek; bu kadarı bir seferde uygulanamıyor.',
      undefined,
    ])
  })

  it('says what was done, and offers to undo it', () => {
    const applied = { operationId: 'op', changed: 340 }
    expect(said({ applied })).toEqual(['340 kayıt değişti.', 'Geri al'])
    expect(said({ applied: { operationId: null, changed: 0 } })?.[1]).toBeUndefined()
    // a rule was written since
    expect(said({ applied, counted: { is: 'counting' } })).toEqual(['Sayılıyor…', undefined])
  })

  it('says after an undoing what was not undone, and what would change now', () => {
    const told = { is: 'undone', reverted: 338, skipped: 2 } as const
    expect(said({ told, counted: will(['lift', 338, 0]) })?.[0]).toBe(
      '338 kayıt geri alındı. Sonradan değişen 2 kayıt tam geri alınmadı. Bu kurallara göre 338 kayıt değişecek (Lift).',
    )
    expect(said({ told: { ...told, skipped: 0 } })?.[0]).toBe('338 kayıt geri alındı.')
  })
})
