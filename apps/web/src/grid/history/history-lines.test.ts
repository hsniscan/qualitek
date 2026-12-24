import { describe, expect, it } from 'vitest'
import type { PastChange, PastField } from '../../api/records-client.ts'
import { blocksOf, listsOf, type HistoryBlock, type HistoryLine } from './history-lines.ts'
import { change, field, linked, operation, page, uuid } from './test-history.ts'

// What is read of a history, put together: one block for an operation, one line for a link (decision 0029, section 5).

const [A, B, C] = [linked(11, 'A'), linked(12, 'B'), linked(13, 'C')]
const linesOf = (
  changes: readonly PastChange[],
  fields: readonly PastField[],
): readonly HistoryLine[] =>
  blocksOf([page([operation(1, changes)], { fields: [...fields] })])[0]?.lines ?? []
const shortly = (line: HistoryLine): unknown => {
  const name = line.field?.name['tr']
  if (line.kind === 'value') return [name, line.old, line.now]
  return line.kind === 'row' ? [name, line.did] : [name, line.went, line.come]
}

describe('a line', () => {
  const owner = field('owner', 'Sahibi', { type: 'link' })

  it('of a link is one, though one ended and another came', () => {
    const changes = [
      change('owner', A, null, { link: uuid(1) }),
      change('owner', null, B, { link: uuid(2) }),
    ]
    expect(linesOf(changes, [owner]).map(shortly)).toEqual([['Sahibi', A, B]])
  })

  it('stands in the order in which the changes were written', () => {
    const fields = [field('height', 'Boy'), owner, field('note', 'Not')]
    const changes = [
      change('note', null, 'x'),
      change('owner', null, A, { link: uuid(1) }),
      change('height', 1, 2),
    ]
    expect(linesOf(changes, fields).map(shortly)).toEqual([
      ['Not', null, 'x'],
      ['Sahibi', null, A],
      ['Boy', 1, 2],
    ])
  })

  it('is one for each numbered place of a link, and one that was moved is gone from the first', () => {
    const [first, second] = [0, 1].map((position) =>
      field('crew', `Ekip ${String(position + 1)}`, { type: 'link', position }),
    ) as [PastField, PastField]
    const changes = [
      change('crew', linked(11, 'A', 0), linked(11, 'A', 1), { link: uuid(1) }),
      change('crew', linked(12, 'B', 1), null, { link: uuid(2) }),
      change('crew', null, linked(13, 'C', 0), { link: uuid(3) }),
    ]
    expect(linesOf(changes, [first, second]).map(shortly)).toEqual([
      ['Ekip 1', linked(11, 'A', 0), linked(13, 'C', 0)],
      ['Ekip 2', linked(12, 'B', 1), linked(11, 'A', 1)],
    ])
  })

  it('of a link to several says who came and who went, and nothing of one that only moved', () => {
    const friends = field('friends', 'Komşular', { type: 'link', many: true })
    const changes = [
      change('friends', A, null, { link: uuid(1) }),
      change('friends', null, B, { link: uuid(2) }),
      change('friends', null, C, { link: uuid(3) }),
      change('friends', linked(14, 'D', 1), linked(14, 'D', 0), { link: uuid(4) }),
    ]
    expect(linesOf(changes, [friends]).map(shortly)).toEqual([['Komşular', [A], [B, C]]])
    expect(linesOf(changes.slice(3), [friends])).toEqual([])
  })

  it('of an extra field is one for each link', () => {
    const hours = field('crew.hours', 'Ekip, Saat', { type: 'number' })
    const changes = [
      change('crew.hours', 1, 2, { link: uuid(1) }),
      change('crew.hours', 3, 4, { link: uuid(2) }),
    ]
    const lines = linesOf(changes, [hours])
    expect(lines.map(shortly)).toEqual([
      ['Ekip, Saat', 1, 2],
      ['Ekip, Saat', 3, 4],
    ])
    expect(new Set(lines.map(({ key }) => key)).size).toBe(2)
  })

  it('is one for each item of a group, and says what became of a row', () => {
    const fields = [
      field('sides.heat', 'Sol, Isı', { item: 'left' }),
      field('sides.heat', 'Sağ, Isı', { item: 'right' }),
      field('rows', 'Ölçümler, satır 1', { item: uuid(5), type: 'table' }),
      field('rows', 'Ölçümler, satır 2', { item: uuid(6), type: 'table' }),
      field('rows', 'Ölçümler, satır 3', { item: uuid(7), type: 'table' }),
    ]
    const changes = [
      change('sides.heat', 'a', 'b', { item: 'left' }),
      change('sides.heat', null, 'c', { item: 'right' }),
      change('rows', null, { position: 0 }, { item: uuid(5) }),
      change('rows', { position: 1 }, null, { item: uuid(6) }),
      change('rows', { position: 2 }, { position: 1 }, { item: uuid(7) }),
    ]
    expect(linesOf(changes, fields).map(shortly)).toEqual([
      ['Sol, Isı', 'a', 'b'],
      ['Sağ, Isı', null, 'c'],
      ['Ölçümler, satır 1', 'row_added'],
      ['Ölçümler, satır 2', 'row_removed'],
      ['Ölçümler, satır 3', 'row_moved'],
    ])
  })

  it('is of the program only when all of it is', () => {
    const own = change('owner', A, null, { link: uuid(1) })
    const byIt = change('owner', null, B, { link: uuid(2), byEngine: true })
    expect(linesOf([own, byIt], [owner])[0]?.byEngine).toBe(false)
    expect(linesOf([byIt], [owner])[0]?.byEngine).toBe(true)
  })
})

describe('a block', () => {
  const height = field('height', 'Boy')
  const only = (blocks: readonly HistoryBlock[]): HistoryBlock => {
    const [block, ...others] = blocks
    if (block === undefined || others.length > 0) throw new Error('not one block')
    return block
  }

  it.each([
    ['edit', null],
    ['revert', 'undone'],
    ['import', 'excel'],
    ['bulk_edit', 'many'],
    ['rule_apply', null],
  ])('%s: %s', (kind, tag) => {
    const one = operation(1, [change('height', 1, 2)], { kind })
    expect(only(blocksOf([page([one], { fields: [height] })])).tag).toBe(tag)
  })

  it('says what was done with the record as a whole', () => {
    const party = { id: uuid(3), name: 'Taşeron A' }
    const changes = [
      change('@deleted', true, false),
      change('@assigned_party', null, party),
      change('@assigned_party', party, null),
    ]
    expect(only(blocksOf([page([operation(1, changes)])]))).toMatchObject({
      deeds: [{ did: 'restored' }, { did: 'given', party }, { did: 'taken', party }],
      lines: [],
    })
    const deleted = operation(1, [change('@deleted', false, true)])
    expect(only(blocksOf([page([deleted])])).deeds).toEqual([{ did: 'deleted' }])
  })

  const opening = [
    change('@created', null, true),
    change('d', null, 'd', { byEngine: true }),
    ...['a', 'b', 'c'].map((path) => change(path, null, path)),
    change('rows', null, { position: 0 }, { item: uuid(5) }),
  ]
  const fields = [
    ...['a', 'b', 'c', 'd'].map((path) => field(path, path)),
    field('rows', 'rows', { item: uuid(5), type: 'table' }),
  ]

  it('of an opening counts what the person filled in: not what the program did, nor the rows', () => {
    const one = operation(1, opening, { opened: true })
    const { deeds, lines } = only(blocksOf([page([one], { fields })]))
    expect(deeds).toEqual([{ did: 'opened', filled: 3 }])
    expect(lines).toHaveLength(5)
  })

  it('that goes on in the next page is one, and is not counted before that has come', () => {
    const newer = operation(2, [change('a', 'a', 'z')])
    const [top, rest] = [opening.slice(3), opening.slice(0, 3)]
    const first = page([newer, operation(1, top, { opened: true })], { fields, next: uuid(7) })
    const second = page([operation(1, rest, { opened: true })], { fields })
    const half = blocksOf([first])
    expect(half.map(({ id }) => id)).toEqual([uuid(902), uuid(901)])
    expect(half[1]?.deeds).toEqual([{ did: 'opened', filled: null }])
    const [, whole] = blocksOf([first, second])
    expect(whole?.deeds).toEqual([{ did: 'opened', filled: 3 }])
    expect(whole?.lines.map((line) => line.field?.path)).toEqual(['a', 'b', 'c', 'rows', 'd'])
    // A page that ended with the operation before it does not hold that one back.
    const later = page([operation(3, [change('a', null, 'y')])], { fields, next: uuid(8) })
    expect(
      blocksOf([page([operation(1, opening, { opened: true })], { fields }), later])[0],
    ).toEqual(expect.objectContaining({ deeds: [{ did: 'opened', filled: 3 }] }))
  })

  it('puts a link together that the page has cut in two', () => {
    const owner = field('owner', 'Sahibi', { type: 'link' })
    const came = operation(1, [change('owner', null, B, { link: uuid(2) })])
    const ended = operation(1, [change('owner', A, null, { link: uuid(1) })])
    const pages = [
      page([came], { fields: [owner], next: uuid(7) }),
      page([ended], { fields: [owner] }),
    ]
    expect(only(blocksOf(pages)).lines.map(shortly)).toEqual([['Sahibi', A, B]])
  })

  it('with nothing to say is left out', () => {
    expect(blocksOf([page([operation(1, [change('@unknown', 1, 2)])])])).toEqual([])
  })
})

it('the options are those of all pages', () => {
  const option = (id: string): { id: string; label: { tr: string }; active: boolean } => ({
    ...{ id, label: { tr: id }, active: true },
  })
  const pages = [
    page([], { lists: { a: [option('x')] } }),
    page([], { lists: { b: [option('y')] } }),
  ]
  expect(Object.keys(listsOf(pages))).toEqual(['a', 'b'])
})
