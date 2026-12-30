// Arranging the card of a type for everybody (decision 0032, 7c): what whoever arranges it is told (D5), what becomes of
// a request (D3, D11), and why one is refused. What each does is in arrange-card-effect.test.ts.
import { describe, expect, it } from 'vitest'
import { applyPatch, validateDefinition } from '@qualitek/definition'
import type { CardLayout, JsonObject } from '@qualitek/definition'
import {
  cardDesign,
  cardOf,
  compileAccess,
  effectiveAccess,
  planAddColumn,
  planArchiveColumn,
  planArrangeCard,
  planRestoreColumn,
} from '../../src/index.ts'
import type { Access, CardDefinition } from '../../src/index.ts'
import { change, person } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  arranger,
  boxAt,
  boxWith,
  closing,
  designOf,
  draftOf,
  edited,
  hide,
  id,
  layoutIn,
  namesIn,
  newIds,
  planOf,
  put,
  removeBox,
  SOUND,
  take,
  told,
  without,
  WRITTEN,
} from './arrange-card-fixture.ts'
import type { DraftCard } from './arrange-card-fixture.ts'
import { accessTo, card, cellsOn } from './card-fixture.ts'
import { arrange, box, boxesOn, CUSTOM, general, REST, tab } from './layout-fixture.ts'

const boxesOf = (definition: JsonObject): CardLayout['tabs'][number]['boxes'] =>
  layoutIn(definition).tabs.flatMap(({ boxes }) => boxes)
const boxOfLayout = (definition: JsonObject, name: string): string | undefined =>
  layoutIn(definition).hidden.includes(name)
    ? 'hidden'
    : boxesOf(definition).find(({ fields }) => fields.includes(name))?.id
const fieldsOf = (definition: JsonObject, box: string): readonly string[] | undefined =>
  boxesOf(definition).find((one) => one.id === box)?.fields

describe('what whoever arranges the card is told', () => {
  it('is the card as it stands, numbered in turn while it is written nowhere', () => {
    const design = designOf(SOUND)
    expect(told(design)).toEqual([
      [
        ['doc', 'twin'],
        ['job', 'keeper'],
        ['day', 'doc.title'],
        ['places'],
        ['group:ends'],
        ['mass'],
        ['helpers'],
        ['asset_no', 'shade', 'note', 'reason'],
        ['log'],
        ['extra', 'bonus'],
      ],
      [['group:trials']],
      [['letter.about']],
      [['letter.copied']],
      [['piece.asset']],
    ])
    expect(design.hidden).toEqual([])
    expect(design.tabs.map((one) => one.id)).toEqual([
      ...['general', id('tab', 1), id('tab', 2), id('tab', 3), id('tab', 4)],
    ])
    expect(design.tabs.flatMap(({ boxes }) => boxes.map((one) => one.id))).toEqual([
      ...['parents', ...[1, 2, 3, 4, 5, 6].map((n) => id('box', n)), 'rest', id('box', 7)],
      ...['custom', id('box', 8), id('box', 9), id('box', 10).replace('10', '0a')],
      id('box', 10).replace('10', '0b'),
    ])
  })

  it('has names for tabs, boxes and fields, says which are tables and which were added', () => {
    const { tabs, hidden } = designOf(WRITTEN)
    expect(tabs.map(({ label }) => label?.['en'] ?? null)).toEqual([
      ...[null, 'Checks en', 'letter en, about en', 'Tables en'],
    ])
    expect(tabs[1]?.boxes).toEqual([
      {
        ...{ id: id('box', 3), label: named('ends') },
        fields: [{ name: 'group:ends', label: named('ends'), table: true }],
      },
      {
        ...{ id: id('box', 4), label: named('Titles') },
        fields: [
          { name: 'doc.title', label: { tr: 'doc tr, title tr', en: 'doc en, title en' } },
          { name: 'asset_no', label: named('asset_no') },
        ],
      },
    ])
    expect(tabs[0]?.boxes.at(-1)).toEqual({
      ...{ id: 'custom', label: null },
      fields: [
        { name: 'extra', label: named('extra'), custom: true },
        { name: 'bonus', label: named('bonus'), custom: true },
      ],
    })
    expect(hidden).toEqual([{ name: 'twin', label: named('twin') }])
  })

  it('is nothing of a type they do not read, and of one there is not', () => {
    const access = accessTo(SOUND, ['viewer'])
    expect(cardDesign(SOUND, access, 'asset')).toBeNull()
    expect(cardDesign(SOUND, access, 'nothing')).toBeNull()
    const nothing = { type: 'nothing', tabs: [], hidden: [] }
    const refusals = ['asset', 'nothing'].map((type) =>
      planArrangeCard(SOUND, access, { ...nothing, type }, newIds()),
    )
    expect(refusals).toEqual([
      ...[
        { ok: false, code: 'not_found' },
        { ok: false, code: 'not_found' },
      ],
    ])
  })

  it('does not say that there is something closed to them, not drawn yet or taken away', () => {
    const definition = without('shade', 'mass', 'reason', 'doc', 'ends', 'twin')
    const design = designOf(definition, { by: arranger(definition) })
    expect(told(design)).toEqual([
      [
        ['day', 'note'],
        ['keeper', 'job'],
        ['extra', 'bonus'],
      ],
      [['asset_no']],
      [['letter.about']],
      [['places'], ['group:trials'], ['helpers'], ['log']],
    ])
    expect(design.hidden).toEqual([])
    const text = JSON.stringify(design)
    expect(text).not.toMatch(/shade|mass|reason|doc|ends|twin|gone|total|image|Look/u)
  })

  it('numbers what is written nowhere without a gap for what they are not told', () => {
    const definition = closing(SOUND, { asset: ['doc', 'twin', 'day', 'ends', 'log'] })
    const { tabs } = designOf(definition, { by: arranger(definition) })
    expect(tabs[0]?.boxes.map((one) => one.id)).toEqual([
      ...[1, 2, 3, 4].map((n) => id('box', n)),
      ...['rest', 'custom'],
    ])
  })

  it('has a box for a table that came after the arrangement: under the rest, and closed with it', () => {
    for (const off of [false, true]) {
      const rest = off ? { ...REST, off: true as const } : REST
      const definition = arrange(SOUND, {
        tabs: [
          { id: 'general', boxes: [rest, box(1, ['day']), CUSTOM] },
          tab(1, [box(2, ['group:ends:s1'])]),
        ],
        hidden: ['group:trials'],
      })
      const design = designOf(definition)
      const general = design.tabs[0]?.boxes ?? []
      expect(general.map(({ fields }) => fields.map(({ name }) => name))).toEqual([
        ['asset_no', 'keeper', 'shade', 'mass', 'doc', 'job', 'note', 'reason', 'twin'],
        ...[['group:ends'], ['helpers'], ['log'], ['places'], ['day'], ['extra', 'bonus']],
      ])
      expect(general.map((one) => one.off === true)).toEqual([
        ...[off, off, off, off, off, false, false],
      ])
      expect(new Set(general.map((one) => one.id)).size).toBe(general.length)
      // the first save gives it a place of its own, and moves nothing
      const plan = edited(definition, (draft) => {
        draft.tabs[0]?.boxes.reverse()
      })
      expect(cellsOn(card(plan.definition)).toSorted()).toEqual(
        cellsOn(card(definition)).toSorted(),
      )
      expect(boxesOf(plan.definition).map(({ fields }) => fields)).toContainEqual(['helpers'])
      expect(boxesOf(plan.definition).every((one) => /^(?:rest|custom|box_)/u.test(one.id))).toBe(
        true,
      )
    }
  })
})

describe('what becomes of a request', () => {
  it('is written whole: the first time with an id for everything, and what is not drawn yet', () => {
    const plan = edited(SOUND, (draft) => {
      hide(draft, 'note')
    })
    const { tabs, hidden } = layoutIn(plan.definition)
    expect(hidden).toEqual(['note'])
    expect(namesIn({ tabs })).toEqual([
      [
        ['doc', 'twin'],
        ['job', 'keeper'],
        ['day', 'doc.title', 'total'],
        ['places'],
        ['group:ends'],
        ['mass'],
        ['helpers'],
        ...[[], ['log'], []],
      ],
      [['group:trials']],
      [['letter.about']],
      [['letter.copied']],
      [['piece.asset']],
    ])
    const ids = tabs.flatMap((one) => [one.id, ...one.boxes.map((inside) => inside.id)])
    expect(new Set(ids).size).toBe(ids.length)
    const own = ids.filter((one) => /_/u.test(one))
    expect(own.length).toBe(ids.length - 4)
    expect(own.every((one) => /^(?:box|tab)_f0{8}/u.test(one))).toBe(true)
    expect(cellsOn(card(plan.definition))).toEqual(
      cellsOn(card(SOUND)).filter((name) => name !== 'note'),
    )
  })

  it('is one patch and one back, and a valid definition', () => {
    for (const definition of [SOUND, WRITTEN]) {
      const plan = edited(definition, (draft) => {
        put(draft, 'rest', 'day')
        draft.tabs.push({
          id: null,
          label: 'New',
          boxes: [{ id: null, label: 'In it', fields: take(draft, 'mass') }],
        })
      })
      expect(validateDefinition(plan.definition).filter(({ kind }) => kind !== 'info')).toEqual([])
      const back = applyPatch(plan.definition, plan.inverse)
      expect(back.ok && back.definition).toEqual(definition)
      // nothing else is another
      const bare = (one: JsonObject): JsonObject =>
        change(arrange(one, null), {
          at: ['record_types', 'asset', 'card_layout'],
          remove: true,
        })
      expect(bare(plan.definition)).toEqual(bare(definition))
    }
  })

  it('puts new boxes and tabs, moved boxes and fields where they are asked for', () => {
    const plan = edited(WRITTEN, (draft) => {
      const [first, checks, letters] = draft.tabs
      first?.boxes.splice(1, 0, {
        id: null,
        label: ' New box ',
        fields: take(draft, 'mass', 'job'),
      })
      const titles = checks?.boxes.pop()
      if (titles) letters?.boxes.unshift(titles)
      draft.tabs.push({
        ...{ id: null, label: 'New tab' },
        boxes: [{ id: null, label: 'Its box', fields: take(draft, 'extra'), off: true }],
      })
    })
    const { tabs } = layoutIn(plan.definition)
    expect(namesIn({ tabs })).toEqual([
      [['day', 'note', 'shade'], ['mass', 'job'], ['gone_field', 'reason'], [], []],
      [['group:ends']],
      [['doc.title', 'asset_no'], ['letter.about']],
      [['places'], ['group:trials'], ['helpers'], ['log']],
      [['extra']],
    ])
    expect(tabs[0]?.boxes[1]?.label).toEqual({ tr: 'New box', en: 'New box' })
    expect(tabs[4]?.label).toEqual({ tr: 'New tab', en: 'New tab' })
    expect(tabs[4]?.boxes[0]?.off).toBe(true)
    // what had the name of its one box has others in it now: its name is written
    expect(tabs[2]?.label).toEqual({ tr: 'letter tr, about tr', en: 'letter en, about en' })
    const seen = card(plan.definition)
    expect(seen.tabs.map(({ label }) => label?.['en'])).toEqual([
      ...[undefined, 'Checks en', 'letter en, about en', 'Tables en', undefined, undefined],
    ])
    expect(cellsOn(seen)).not.toContain('extra')
  })

  it('leaves a tab with one box the name it has when the box gets another', () => {
    const plan = edited(WRITTEN, (draft) => {
      boxWith(draft, 'letter.about').label = 'Papers'
    })
    const called = { tr: 'letter tr, about tr', en: 'letter en, about en' }
    expect(layoutIn(plan.definition).tabs[2]?.label).toEqual(called)
    const tab = designOf(plan.definition).tabs[2]
    expect([tab?.label, tab?.boxes[0]?.label]).toEqual([called, { tr: 'Papers', en: 'Papers' }])
    expect(plan.effect.tabs.renamed).toEqual([])
    // Nothing is written of a tab whose box keeps its name.
    const other = edited(WRITTEN, (draft) => {
      hide(draft, 'mass')
    })
    expect(layoutIn(other.definition).tabs[2]?.label).toBeUndefined()
  })
  it('may call another tab what the one box of a tab is called now', () => {
    const plan = edited(WRITTEN, (draft) => {
      boxWith(draft, 'letter.about').label = 'Papers'
      draft.tabs.push({
        ...{ id: null, label: 'Papers' },
        boxes: [{ id: null, label: 'In it', fields: take(draft, 'mass') }],
      })
    })
    expect(designOf(plan.definition).tabs.map(({ label }) => label?.['en'])).toEqual(
      expect.arrayContaining(['letter en, about en', 'Papers']),
    )
  })

  it('changes a name in every language, and none that was not given another', () => {
    const plan = edited(WRITTEN, (draft) => {
      boxWith(draft, 'day').label = 'Other'
      boxWith(draft, 'group:ends').label = 'Both ends'
      hide(draft, 'mass')
    })
    const labels = boxesOf(plan.definition).map(({ label }) => label)
    expect(labels[0]).toEqual({ tr: 'Other', en: 'Other' })
    expect(labels[1]).toEqual(named('Look'))
    expect(
      boxesOf(plan.definition).find(({ fields }) => fields[0] === 'group:ends')?.label,
    ).toEqual({ tr: 'Both ends', en: 'Both ends' })
    expect(layoutIn(plan.definition).tabs[1]?.label).toEqual(named('Checks'))
    // the same name is none that is given
    const same = change(WRITTEN, {
      at: ['record_types', 'asset', 'card_layout', 'tabs', 0, 'boxes', 0, 'label'],
      set: { tr: 'Boy', en: 'Boy' },
    })
    const draft = draftOf(designOf(same))
    boxWith(draft, 'day').label = 'Boy '
    expect(planOf(same, draft)).toMatchObject({ problems: [{ at: '$', rule: 'same' }] })
    // and what a table is called by itself is not written, though it is given
    const ends = change(WRITTEN, {
      at: ['record_types', 'asset', 'field_groups', 'ends', 'label'],
      set: { tr: 'Ends', en: 'Ends' },
    })
    const given = edited(ends, (one) => {
      boxWith(one, 'group:ends').label = 'Ends'
      hide(one, 'day')
    })
    expect(boxesOf(given.definition).find((one) => one.id === id('box', 3))).toEqual({
      ...{ id: id('box', 3), fields: ['group:ends'] },
    })
  })

  it('drops an empty box and an empty tab, but for the two that are always there', () => {
    const plan = edited(WRITTEN, (draft) => {
      put(draft, 'rest', 'doc.title', 'asset_no')
      boxWith(draft, 'extra').fields = []
      hide(draft, 'extra', 'bonus')
      draft.tabs.push({
        id: null,
        label: 'Nothing',
        boxes: [{ id: null, label: 'In it', fields: [] }],
      })
      draft.tabs[0]?.boxes.push({ id: null, fields: [] })
    })
    const { tabs } = layoutIn(plan.definition)
    expect(tabs).toHaveLength(4)
    expect(tabs[1]?.boxes).toHaveLength(1)
    expect(tabs[0]?.boxes.map((one) => one.id)).toEqual([
      ...[id('box', 1), id('box', 2), 'rest', 'custom'],
    ])
    // a value past a link stands nowhere by itself
    expect(fieldsOf(plan.definition, 'rest')).toEqual(['doc.title'])
    expect(cellsOn(card(plan.definition))).toContain('doc.title')
  })

  it('takes a box out of a tab that goes, and closes and opens the rest', () => {
    const plan = edited(WRITTEN, (draft) => {
      const [first, ...others] = draft.tabs
      const gone = others.splice(0, 1)
      first?.boxes.push(...gone.flatMap(({ boxes }) => boxes))
      draft.tabs = [...(first ? [first] : []), ...others]
      boxAt(draft, 'rest').off = true
    })
    const { tabs } = layoutIn(plan.definition)
    expect(namesIn({ tabs })).toEqual([
      [
        ...[['day', 'note', 'shade'], ['mass', 'gone_field', 'reason'], [], []],
        ...[['group:ends'], ['doc.title', 'asset_no']],
      ],
      [['letter.about']],
      [['places'], ['group:trials'], ['helpers'], ['log']],
    ])
    expect(cellsOn(card(plan.definition))).not.toContain('job')
    // what is added later is seen all the same
    expect(cellsOn(card(plan.definition))).toContain('bonus')
    const again = edited(plan.definition, (draft) => {
      delete boxAt(draft, 'rest').off
    })
    expect(cellsOn(card(again.definition))).toContain('job')
  })

  it('makes no id, and refuses one that is none or was given before', () => {
    const draft = draftOf(designOf(WRITTEN))
    hide(draft, 'day')
    const by = accessTo(WRITTEN)
    const never = (): string => {
      throw new Error('asked for an id')
    }
    expect(planArrangeCard(WRITTEN, by, draft, never).ok).toBe(true)
    draft.tabs.push({
      id: null,
      label: 'A',
      boxes: [{ id: null, label: 'B', fields: take(draft, 'mass') }],
    })
    draft.tabs.push({
      id: null,
      label: 'C',
      boxes: [{ id: null, label: 'D', fields: take(draft, 'note') }],
    })
    expect(() => planArrangeCard(WRITTEN, by, draft, () => 'nothing')).toThrow(RangeError)
    expect(() => planArrangeCard(WRITTEN, by, draft, () => 'f'.repeat(12))).toThrow(RangeError)
  })
})

describe('what they are not told', () => {
  it('stays in its box and behind what it stood behind, whatever becomes of its neighbour', () => {
    const definition = without('note', 'reason')
    const by = arranger(definition)
    const change = (edit: (draft: DraftCard) => void): JsonObject =>
      edited(definition, edit, by).definition
    const hidden = change((draft) => {
      hide(draft, 'day')
    })
    expect(fieldsOf(hidden, id('box', 1))).toEqual(['note', 'shade'])
    expect(layoutIn(hidden).hidden).toEqual(['twin', 'gone_hidden', 'day'])
    const moved = change((draft) => {
      put(draft, id('box', 2), 'day')
      put(draft, id('box', 1), 'job')
    })
    expect(fieldsOf(moved, id('box', 1))).toEqual(['note', 'shade', 'job'])
    expect(fieldsOf(moved, id('box', 2))).toEqual(['mass', 'gone_field', 'reason', 'day'])
    const turned = change((draft) => {
      boxAt(draft, id('box', 1)).fields = ['shade', 'day']
    })
    expect(fieldsOf(turned, id('box', 1))).toEqual(['shade', 'day', 'note'])
  })

  it('stays hidden, and what is not hidden is not', () => {
    const definition = without('twin', 'day')
    const by = arranger(definition)
    const plan = edited(
      definition,
      (draft) => {
        expect(draft.hidden).toEqual([])
        hide(draft, 'mass')
      },
      by,
    )
    expect(layoutIn(plan.definition).hidden).toEqual(['twin', 'gone_hidden', 'mass'])
    expect(boxOfLayout(plan.definition, 'day')).toBe(id('box', 1))
    const shown = edited(
      plan.definition,
      (draft) => {
        put(draft, 'rest', 'mass')
      },
      arranger(plan.definition),
    )
    expect(layoutIn(shown.definition).hidden).toEqual(['twin', 'gone_hidden'])
  })

  it('goes where it stands by itself when its box goes, or is named among the rest', () => {
    const definition = without('reason', 'mass', 'doc')
    const by = arranger(definition)
    const plan = edited(
      definition,
      (draft) => {
        // of 'Titles' they see one field of two, of 'Look' none: that one they are not told of
        put(draft, 'rest', ...removeBox(draft, id('box', 4)))
        put(draft, 'rest', ...removeBox(draft, id('box', 1)))
      },
      by,
    )
    expect(boxOfLayout(plan.definition, 'doc.title')).toBe('rest')
    expect(boxOfLayout(plan.definition, 'reason')).toBe(id('box', 2))
    expect(cellsOn(card(plan.definition)).toSorted()).toEqual(cellsOn(card(definition)).toSorted())
    const added = arrange(definition, {
      tabs: [general(box(1, ['bonus', 'extra', 'gone.name', 'reason', 'day']))],
      hidden: [],
    })
    const who = closing(added, { asset: ['bonus', 'reason'] })
    const after = edited(
      who,
      (draft) => {
        put(draft, 'custom', 'extra')
        put(draft, 'rest', 'day')
      },
      arranger(who),
    )
    const boxes = boxesOn(card(after.definition))
    const inside = (name: string): readonly string[] =>
      cellsOn({
        ...card(after.definition),
        tabs: [{ id: '', label: null, boxes: boxes.filter((one) => one.id === name) }],
      })
    expect(inside('custom')).toEqual(['extra', 'bonus'])
    expect(inside('rest')).toContain('reason')
    expect(fieldsOf(after.definition, 'rest')).toEqual(['gone.name'])
  })

  it('stays in its tab with its name, and goes to the end of the first one when that goes', () => {
    const definition = without('ends', 'places')
    const by = arranger(definition)
    const same = edited(
      definition,
      (draft) => {
        const [, checks, letters] = draft.tabs
        letters?.boxes.push({ id: null, label: 'More', fields: take(draft, 'day') })
        expect(checks?.boxes).toHaveLength(1)
        draft.tabs[3]?.boxes.reverse()
      },
      by,
    )
    expect(namesIn(layoutIn(same.definition))).toEqual([
      [['note', 'shade'], ['mass', 'gone_field', 'reason'], [], []],
      [['group:ends'], ['doc.title', 'asset_no']],
      [['letter.about'], ['day']],
      [['places'], ['log'], ['helpers'], ['group:trials']],
    ])
    const plan = edited(
      definition,
      (draft) => {
        const [first, checks, ...others] = draft.tabs
        first?.boxes.unshift(...(checks?.boxes ?? []))
        draft.tabs = [...(first ? [first] : []), ...others]
      },
      by,
    )
    const [first] = layoutIn(plan.definition).tabs
    expect(first?.boxes.map((one) => one.id)).toEqual([
      ...[id('box', 4), id('box', 1), id('box', 2), 'rest', 'custom', id('box', 3)],
    ])
    expect(JSON.stringify(plan.effect)).not.toMatch(/ends|places/u)
  })

  it('keeps a tab they see nothing of where it is', () => {
    const definition = closing(WRITTEN, { asset: ['day'], letter: ['about'] })
    const by = arranger(definition)
    expect(designOf(definition, { by }).tabs.map((one) => one.id)).toEqual([
      ...['general', id('tab', 1), id('tab', 3)],
    ])
    const plan = edited(
      definition,
      (draft) => {
        const [first, checks, tables] = draft.tabs
        if (first && checks && tables) draft.tabs = [first, tables, checks]
      },
      by,
    )
    expect(layoutIn(plan.definition).tabs.map((one) => one.id)).toEqual([
      ...['general', id('tab', 3), id('tab', 1), id('tab', 2)],
    ])
  })
})

describe('a column that is taken away', () => {
  const OWNER = person([], { accountOwner: true, isMember: false, partyId: null, people: 'owner' })
  // the added column is closed to the readers of the other tests
  const by = (definition: JsonObject): Access => effectiveAccess(compileAccess(definition), OWNER)
  const FIELD = 'field_0123456789ab'
  const base = change(WRITTEN, { at: ['views', 'asset_table', 'edit'], set: 'inline' })

  it('comes back to its box, or stays hidden, though the card was arranged again without it', () => {
    const asked = { type: 'text', label: 'Paint', after: 'asset_no' } as const
    const added = planAddColumn(
      base,
      { view: 'asset_table', column: asked },
      { field: FIELD, list: 'list_0123456789ab' },
      OWNER,
    )
    if (!added.ok) throw new Error(JSON.stringify(added))
    expect(
      boxWith(draftOf(designOf(added.definition, { by: by(added.definition) })), FIELD).id,
    ).toBe('custom')
    for (const isHidden of [false, true]) {
      const placed = edited(
        added.definition,
        (draft) => {
          if (isHidden) hide(draft, FIELD)
          else boxAt(draft, id('box', 1)).fields = ['day', ...take(draft, FIELD), 'note', 'shade']
        },
        by(added.definition),
      )
      const away = planArchiveColumn(placed.definition, { view: 'asset_table', field: FIELD })
      if (!away.ok) throw new Error(JSON.stringify(away))
      expect(JSON.stringify(designOf(away.definition, { by: by(away.definition) }))).not.toContain(
        FIELD,
      )
      const between = edited(
        away.definition,
        (draft) => {
          put(draft, id('box', 2), 'day')
        },
        by(away.definition),
      )
      const back = planRestoreColumn(between.definition, { view: 'asset_table', field: FIELD })
      if (!back.ok) throw new Error(JSON.stringify(back))
      expect(boxOfLayout(back.definition, FIELD)).toBe(isHidden ? 'hidden' : id('box', 1))
      const seen = cellsOn(cardOf(by(back.definition), 'asset') as CardDefinition)
      if (isHidden) expect(seen).not.toContain(FIELD)
      else expect(seen.slice(0, 3)).toEqual([FIELD, 'note', 'shade'])
    }
  })
})
