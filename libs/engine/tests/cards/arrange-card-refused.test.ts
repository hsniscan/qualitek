// Why another arrangement of a card is refused (decision 0032, 7c): in words that do not tell what is closed to whoever asks
// (D5), and how much there can be on a card.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import type { ArrangeCard } from '../../src/index.ts'
import { DOCUMENT_LIMITS, fitted } from '../../src/cards/whole-card.ts'
import type { CardSize, WholeCard } from '../../src/cards/whole-card.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  arranger,
  boxAt,
  closing,
  designOf,
  draftOf,
  edited,
  hide,
  id,
  layoutIn,
  namesIn,
  planned,
  planOf,
  put,
  removeBox,
  SOUND,
  take,
  without,
  WRITTEN,
} from './arrange-card-fixture.ts'
import type { DraftCard } from './arrange-card-fixture.ts'
import { arrange, box, general } from './layout-fixture.ts'

// ----------------------------------------------------------------------------- why a request is refused
const invalid = (at: string, rule: string): unknown => ({
  ...{ ok: false, code: 'validation_failed', problems: [{ at, rule }] },
})

const WRITTEN_TABS = layoutIn(WRITTEN).tabs.length

describe('a request is refused', () => {
  const definition = without('mass', 'doc', 'ends')
  const by = arranger(definition)
  const refusalOf = (edit: (draft: DraftCard) => void): unknown => {
    const draft = draftOf(designOf(definition, { by }))
    edit(draft)
    return planOf(definition, draft, by)
  }

  it('in the same words for what they do not see, what is not there, what is there twice and what is missing', () => {
    const add = (name: string) => (draft: DraftCard) => {
      boxAt(draft, id('box', 1)).fields = ['day', 'note', 'shade', name]
    }
    const names = [
      'mass',
      'doc.title',
      'group:ends',
      'total',
      'gone_field',
      'gone_hidden',
      'nothing',
      '',
      'day',
    ]
    const refusals = [
      ...names.map((name) => refusalOf(add(name))),
      ...names.map((name) =>
        refusalOf((draft) => {
          draft.hidden.push(name)
        }),
      ),
      refusalOf((draft) => {
        boxAt(draft, id('box', 1)).fields = ['day', 'note']
      }),
      refusalOf((draft) => {
        removeBox(draft, id('box', 6))
      }),
    ]
    for (const refusal of refusals) expect(refusal).toEqual(invalid('fields', 'enum'))
  })

  it('in the same words for every tab and box that is none of theirs, or is there twice', () => {
    const refusals = [
      // the box of 'mass' and 'reason' is told, that of the ends is not
      ...[id('box', 3), id('box', 99), 'rest', id('box', 1), 'parents'].map((one) =>
        refusalOf((draft) => {
          draft.tabs[1]?.boxes.push({ id: one, fields: take(draft, 'day') })
        }),
      ),
      ...['general', id('tab', 9), id('tab', 1)].map((one) =>
        refusalOf((draft) => {
          draft.tabs.push({ id: one, boxes: [] })
        }),
      ),
      refusalOf((draft) => {
        draft.tabs.reverse()
      }),
      refusalOf((draft) => {
        draft.tabs = []
      }),
      ...['rest', 'custom'].map((one) =>
        refusalOf((draft) => {
          hide(draft, ...removeBox(draft, one))
        }),
      ),
      refusalOf((draft) => {
        const [first, second] = draft.tabs
        const custom = first?.boxes.pop()
        if (custom) second?.boxes.push(custom)
      }),
    ]
    for (const refusal of refusals) expect(refusal).toEqual(invalid('tabs', 'enum'))
  })

  it('when a table leaves its box, or something comes into it', () => {
    const fields = invalid('fields', 'table')
    expect(
      refusalOf((draft) => {
        put(draft, 'rest', 'group:trials')
      }),
    ).toEqual(fields)
    expect(
      refusalOf((draft) => {
        put(draft, id('box', 7), 'day')
      }),
    ).toEqual(fields)
    expect(
      refusalOf((draft) => {
        draft.tabs[0]?.boxes.push({ id: null, label: 'New', fields: take(draft, 'places') })
      }),
    ).toEqual(fields)
    expect(
      refusalOf((draft) => {
        hide(draft, 'helpers')
      }),
    ).toEqual(invalid('hidden', 'table'))
  })

  it('unless the table was hidden: that gets a box of its own, or stays', () => {
    const hidden = arrange(SOUND, { tabs: [general()], hidden: ['group:ends', 'log', 'day'] })
    const plan = edited(hidden, (draft) => {
      draft.tabs[0]?.boxes.unshift({ id: null, fields: take(draft, 'log') })
    })
    expect(namesIn(layoutIn(plan.definition))).toEqual([
      [['log'], [], ['group:trials'], ['helpers'], ['places'], []],
    ])
    expect(layoutIn(plan.definition).hidden).toEqual(['group:ends', 'day'])
    const draft = draftOf(designOf(hidden))
    put(draft, 'rest', 'log')
    expect(planOf(hidden, draft)).toEqual(fieldsTable)
  })
  const fieldsTable = invalid('fields', 'table')

  it('for a name that is none, too long, needed or not to be given', () => {
    const at = 'tabs/0/boxes/0/label'
    const named = (label: string): unknown =>
      refusalOf((draft) => {
        boxAt(draft, id('box', 1)).label = label
      })
    expect(named('')).toEqual(invalid(at, 'minLength'))
    expect(named('  ')).toEqual(invalid(at, 'minLength'))
    expect(named('a'.repeat(61))).toEqual(invalid(at, 'maxLength'))
    expect(named(` ${'a'.repeat(60)} `)).toMatchObject({ ok: true })
    expect(named('a\u200bb')).toEqual(invalid(at, 'pattern'))
    // also of what would be dropped for being empty: what was asked for is kept as it was asked
    const dropped = (label: string): unknown =>
      refusalOf((draft) => {
        hide(draft, 'day')
        draft.tabs.push({ id: null, label: 'Mine', boxes: [{ id: null, label, fields: [] }] })
      })
    const last = `tabs/${String(WRITTEN_TABS)}/boxes/0/label`
    for (const [label, rule] of [
      ['a'.repeat(42_000), 'maxLength'],
      ['a\u0000', 'pattern'],
      ['a\ud800', 'pattern'],
    ] as const)
      expect(dropped(label)).toEqual(invalid(last, rule))
    const add = (tab: string | undefined, box: string | undefined): unknown =>
      refusalOf((draft) => {
        const inside = {
          id: null,
          ...(box === undefined ? {} : { label: box }),
          fields: take(draft, 'day'),
        }
        draft.tabs.push({ id: null, ...(tab === undefined ? {} : { label: tab }), boxes: [inside] })
      })
    expect(add(undefined, 'A')).toEqual(invalid('tabs/4/label', 'required'))
    expect(add('A', undefined)).toEqual(invalid('tabs/4/boxes/0/label', 'required'))
    expect(add('A', 'A')).toMatchObject({ ok: true })
    const fixed = [
      refusalOf((draft) => {
        boxAt(draft, 'rest').label = 'A'
      }),
      refusalOf((draft) => {
        boxAt(draft, 'custom').label = 'A'
      }),
    ]
    expect(fixed).toEqual([
      invalid('tabs/0/boxes/2/label', 'fixed'),
      invalid('tabs/0/boxes/3/label', 'fixed'),
    ])
    expect(
      refusalOf((draft) => {
        Object.assign(draft.tabs[0] ?? {}, { label: 'A' })
      }),
    ).toEqual(invalid('tabs/0/label', 'fixed'))
  })

  it('for a name that looks like another tab, or another box of the tab: of those they are told', () => {
    const name = (edit: (draft: DraftCard) => void): unknown => refusalOf(edit)
    const tabAt = (n: number, label: string) => (draft: DraftCard) => {
      Object.assign(draft.tabs[n] ?? {}, { label })
    }
    expect(name(tabAt(3, 'CHECKS  tr'))).toEqual(invalid('tabs/3/label', 'uniqueItems'))
    // the name of its one box is that of a tab as well
    expect(name(tabAt(1, 'Letter en, ABOUT EN'))).toEqual(invalid('tabs/1/label', 'uniqueItems'))
    expect(name(tabAt(1, 'Tables'))).toMatchObject({ ok: true })
    const boxNamed = (box: string, label: string) => (draft: DraftCard) => {
      boxAt(draft, box).label = label
    }
    expect(name(boxNamed(id('box', 7), 'Helpers EN'))).toEqual(
      invalid('tabs/3/boxes/1/label', 'uniqueItems'),
    )
    // 'Look', the box of 'mass' and 'reason', is told; 'ends' beside 'Titles' is not, nor is a box of another tab
    expect(name(boxNamed(id('box', 1), 'look tr'))).toEqual(
      invalid('tabs/0/boxes/0/label', 'uniqueItems'),
    )
    expect(name(boxNamed(id('box', 4), 'ends en'))).toMatchObject({ ok: true })
    expect(name(boxNamed(id('box', 1), 'Titles tr'))).toMatchObject({ ok: true })
  })

  it("when nothing is another, and when 'custom' is closed", () => {
    expect(refusalOf(() => undefined)).toEqual(invalid('$', 'same'))
    expect(
      refusalOf((draft) => {
        // the order there is that of the table
        boxAt(draft, 'rest').fields = boxAt(draft, 'rest').fields.toReversed()
        draft.tabs.push({ id: null, label: 'Nothing', boxes: [] })
        boxAt(draft, id('box', 1)).off = false
      }),
    ).toEqual(invalid('$', 'same'))
    expect(
      refusalOf((draft) => {
        boxAt(draft, 'custom').off = true
      }),
    ).toEqual(invalid('tabs/0/boxes/3/off', 'fixed'))
  })

  it('in a definition that is not valid today', () => {
    const outdated = change(WRITTEN, { at: ['modules', 'jobs', 'menu'], set: ['nothing_such'] })
    const draft = draftOf(designOf(outdated))
    hide(draft, 'day')
    expect(planOf(outdated, draft)).toEqual({ ok: false, code: 'definition_outdated' })
  })
})

// ----------------------------------------------------------------------------- how much there can be
describe('how much there can be', () => {
  /** With so many more fields, all of them on the card and in no table. */
  const wide = (count: number): JsonObject =>
    change(
      SOUND,
      ...Array.from({ length: count }, (_, n) => ({
        at: ['record_types', 'asset', 'fields', `w${String(n)}`],
        set: { type: 'text', label: named(`w${String(n)}`) },
      })),
    )
  const names = (from: number, to: number): string[] =>
    Array.from({ length: to - from }, (_, n) => `w${String(from + n)}`)

  it('counts the tabs, the boxes and the fields somebody asks for, and no other', () => {
    const definition = closing(
      arrange(wide(80), { tabs: [general(box(1, names(0, 40)))], hidden: ['w41', 'w42'] }),
      { asset: ['w0', 'w1', 'w41', 'w42', 'day'] },
    )
    const by = arranger(definition)
    const asked = (tabs: number, boxes: number): ReturnType<typeof planOf> => {
      const draft = draftOf(designOf(definition, { by }))
      const free = names(2, 40)
      // general has the table boxes and the two that are always there beside the first one
      const own = draft.tabs[0]?.boxes.length ?? 0
      for (let n = 1; n < tabs; n += 1)
        draft.tabs.push({
          id: null,
          label: `tab ${String(n)}`,
          boxes: [{ id: null, label: 'one', fields: take(draft, free.shift() ?? '') }],
        })
      for (let n = own + tabs - 1; n < boxes; n += 1)
        draft.tabs[0]?.boxes.push({
          id: null,
          label: `box ${String(n)}`,
          fields: take(draft, free.shift() ?? ''),
        })
      return planOf(definition, draft, by)
    }
    expect(asked(30, 10)).toMatchObject({ ok: true })
    expect(asked(31, 10)).toEqual(invalid('tabs', 'maxItems'))
  })

  it('takes 100 boxes and 400 fields, and one more of neither', () => {
    const definition = wide(401)
    const draft = (boxes: number): ArrangeCard => {
      const one = draftOf(designOf(definition))
      const own = one.tabs.flatMap((tab) => tab.boxes).length
      for (const [n, name] of names(0, boxes - own).entries())
        one.tabs[0]?.boxes.push({ id: null, label: `box ${String(n)}`, fields: take(one, name) })
      return one
    }
    expect(planOf(definition, draft(101))).toEqual(invalid('boxes', 'maxItems'))
    expect(planOf(definition, draft(100))).toEqual(invalid('fields', 'maxItems'))
    const fewer = wide(300)
    const all = designOf(fewer).tabs.flatMap(({ boxes }) => boxes.flatMap(({ fields }) => fields))
    const full = wide(300 + 400 - all.length)
    const last = draftOf(designOf(full))
    hide(last, 'day')
    expect(planned(full, last).ok).toBe(true)
    const over = wide(301 + 400 - all.length)
    const more = draftOf(designOf(over))
    hide(more, 'day')
    expect(planOf(over, more)).toEqual(invalid('fields', 'maxItems'))
  })

  it('keeps the whole within what a definition takes: the last names of nothing go, and nobody is refused for them', () => {
    const live = names(0, 390)
    const gone = Array.from({ length: 410 }, (_, n) => `gone_${String(n)}`)
    const alone = gone.slice(0, 197).map((name, n) => box(n + 2, [name], { label: named(name) }))
    const layout = {
      tabs: [general(box(1, live, { label: named('Live') }), ...alone)],
      hidden: gone.slice(197),
    }
    const inside = (tabs: typeof layout.tabs): readonly string[] =>
      tabs.flatMap(({ boxes }) => boxes.flatMap(({ fields }) => fields))
    // as full as it can be, of what the arranger is told nothing of
    const size = [layout.tabs[0]?.boxes.length, inside(layout.tabs).length + layout.hidden.length]
    expect(size).toEqual([DOCUMENT_LIMITS.boxes, DOCUMENT_LIMITS.names])
    const definition = closing(arrange(wide(390), layout), { asset: live })
    const by = arranger(definition)
    const plan = edited(
      definition,
      (draft) => {
        draft.tabs[0]?.boxes.unshift({ id: null, label: 'New', fields: take(draft, 'day', 'note') })
      },
      by,
    )
    const { tabs, hidden } = layoutIn(plan.definition)
    const kept = [...inside(tabs as typeof layout.tabs), ...hidden]
    expect(tabs.flatMap(({ boxes }) => boxes)).toHaveLength(DOCUMENT_LIMITS.boxes)
    expect(kept).toHaveLength(DOCUMENT_LIMITS.names)
    // Six boxes more than there were: the new one, and one for each table, which was written nowhere before. So the last
    // six with a name of nothing go, and then the last of the hidden ones; no field that is only closed to them.
    const tables = ['group:ends', 'group:trials', 'helpers', 'places', 'log']
    const left = gone.filter((_, n) => (n < 191 || n > 196) && n !== 409)
    expect(kept.toSorted()).toEqual([...live, 'day', 'note', ...tables, ...left].toSorted())
    // and whoever asked hears of what they did alone
    expect(JSON.stringify(plan.effect)).not.toMatch(/gone_|"w\d|Live/u)
    expect(plan.effect).toMatchObject({ boxes: { removed: [] }, fields: { hidden: [] } })
  })

  it('lets go of the last names of nothing first, and never of what is only closed to somebody', () => {
    const LIVE = new Set(['a', 'b', 'c', 'd'])
    const entryOf = (name: string): { is: 'part'; name: string; only: null } | undefined =>
      LIVE.has(name) ? { is: 'part', name, only: null } : undefined
    const one = (key: string, ...inside: string[]): WholeCard['tabs'][number]['boxes'][number] => ({
      ...{ key, id: key, label: null, isOff: false, names: inside },
    })
    const at = (key: string, ...boxes: ReturnType<typeof one>[]): WholeCard['tabs'][number] => ({
      ...{ key, id: key, label: null, boxes },
    })
    const whole: WholeCard = {
      tabs: [
        at('general', one('b1', 'a', 'x1', 'b'), one('rest'), one('custom'), one('b2', 'x2')),
        at('t1', one('b3', 'x3')),
        at('t2', one('b4', 'c'), one('b5', 'x4')),
      ],
      hidden: ['x5', 'd', 'x6'],
    }
    const kept = (limits: Partial<CardSize>): unknown => {
      const { tabs, hidden } = fitted(whole, { entryOf }, { ...DOCUMENT_LIMITS, ...limits })
      return [tabs.map(({ boxes }) => boxes.map(({ names: inside }) => inside.join())), hidden]
    }
    const all = [
      [['a,x1,b', '', '', 'x2'], ['x3'], ['c', 'x4']],
      ['x5', 'd', 'x6'],
    ]
    expect(kept({})).toEqual(all)
    expect(kept({ names: 10 })).toEqual(all)
    expect(kept({ names: 8 })).toEqual([[['a,x1,b', '', '', 'x2'], ['x3'], ['c', 'x4']], ['d']])
    expect(kept({ names: 7 })).toEqual([[['a,x1,b', '', '', 'x2'], ['x3'], ['c']], ['d']])
    expect(kept({ names: 1 })).toEqual([[['a,b', '', ''], ['c']], ['d']])
    expect(kept({ boxes: 6 })).toEqual([
      [['a,x1,b', '', '', 'x2'], ['x3'], ['c']],
      ['x5', 'd', 'x6'],
    ])
    expect(kept({ boxes: 1 })).toEqual([
      [['a,x1,b', '', ''], ['c']],
      ['x5', 'd', 'x6'],
    ])
    expect(kept({ tabs: 2 })).toEqual([
      [
        ['a,x1,b', '', '', 'x2'],
        ['c', 'x4'],
      ],
      ['x5', 'd', 'x6'],
    ])
    expect(kept({ tabs: 1 })).toEqual([
      [
        ['a,x1,b', '', '', 'x2'],
        ['c', 'x4'],
      ],
      ['x5', 'd', 'x6'],
    ])
  })
})
