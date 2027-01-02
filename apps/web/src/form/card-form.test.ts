import { describe, expect, it } from 'vitest'
import type { CardLayout } from '../api/card-schemas.ts'
import type { ReadRecord } from '../api/records-client.ts'
import { changesOf } from '../grid/write/cell-spot.ts'
import { formOfCard } from './card-form.ts'
import { fieldsOf, readDraft } from './draft.ts'
import { entryOfNames } from './named-entry.ts'
import { formOver, keyOf, standsIn } from './over-record.ts'

// The window of a record whose kind has no form of its own (decision 0032): what its card lets this person write, in
// the order of the card, and only what is another value is sent.

const named = (tr: string): { tr: string; en: string } => ({ tr, en: tr })
const plain = (path: string, type: string, write: object = {}): object => ({
  ...{ path, label: named(path), type },
  write: { field: path, required: false, ...write },
})
const LAYOUT = {
  ...{ type: 'lift', label: named('Asansör'), lists: {}, header: { fields: [] }, stamp: 's' },
  tabs: [
    {
      ...{ id: 'general', label: null },
      boxes: [
        {
          ...{ kind: 'links', id: 'parents', label: null },
          fields: [plain('hall', 'link', { link: true })],
        },
        {
          ...{ kind: 'facts', id: 'b1', label: named('Tarihler') },
          fields: [
            plain('day', 'date'),
            plain('closed', 'text'),
            { path: 'made', label: named('made'), type: 'number' },
            plain('crew', 'link', { link: true, many: true }),
          ],
        },
        {
          ...{ kind: 'group', id: 'g', group: 'checks', label: null, onlyFilled: true },
          columns: [
            {
              path: 'result',
              label: named('Sonuç'),
              type: 'text',
              write: { field: 'checks.result', required: false },
            },
          ],
          rows: [{ item: 'k1', label: named('Birinci') }],
        },
      ],
    },
  ],
} as unknown as CardLayout
const RECORD = {
  ...{ id: 'r', version: 1, key: 'r', closed: [] },
  can: { delete: false, assign: false, writable: ['hall', 'day', 'crew', 'checks.result'] },
  values: {
    hall: { items: [{ id: 'h1', link: 'l1', key: 'H-1', label: 'H-1' }], hasHidden: false },
    day: '2026-12-01',
    closed: 'x',
    crew: { items: [{ id: 'c1', link: 'l2', key: 'C-1', label: 'C-1' }], hasHidden: true },
  },
} as unknown as ReadRecord

const made = (): ReturnType<typeof formOfCard> =>
  formOfCard(LAYOUT, { locale: 'tr', today: '2027-01-02', names: new Map() })

describe('the window made of a card', () => {
  it('has the fields that are written, in the boxes of the card, and the filled-only rows folded', () => {
    const form = made()
    expect(form.sections.map(({ label }) => label?.['tr'])).toEqual([
      ...['Bağlı olduğu kayıtlar', 'Tarihler', 'Birinci'],
    ])
    expect(form.sections.map(({ folded }) => folded)).toEqual([undefined, undefined, true])
    expect(fieldsOf(form).map(keyOf)).toEqual([
      'hall',
      'day',
      'closed',
      'crew',
      'checks.result[k1]',
    ])
  })

  it('has nothing of a field this person may not write in the record', () => {
    const over = formOver(made(), RECORD, new Set(), 'tr')
    expect(fieldsOf(over).map(keyOf)).toEqual(['hall', 'day', 'crew', 'checks.result[k1]'])
  })

  it('sends nothing as it stands, and of what is typed only that', () => {
    const form = made()
    const stands = standsIn(form, RECORD, 'tr')
    expect(readDraft(form, stands.entries, 'tr', stands).changes).toEqual([])
    const draft = { ...stands.entries, day: '05.12.2026', hall: entryOfNames(['h2']) }
    const { changes } = readDraft(form, draft, 'tr', stands)
    expect(changesOf(changes)).toEqual({ hall: { id: 'h2' }, day: '2026-12-05' })
  })

  it('takes no number that was only half typed', () => {
    const form = made()
    const stands = standsIn(form, RECORD, 'tr')
    const draft = { ...stands.entries, hall: entryOfNames([], 'H-') }
    const { problems, changes } = readDraft(form, draft, 'tr', stands)
    expect([...problems]).toEqual([['hall', 'not_chosen']])
    expect(changes).toEqual([])
  })

  it('sends what stands there where something waits and it was typed again', () => {
    const form = made()
    const stands = standsIn(form, RECORD, 'tr')
    const { changes } = readDraft(form, stands.entries, 'tr', stands, new Set(['day']))
    expect(changesOf(changes)).toEqual({ day: '2026-12-01' })
  })
})
