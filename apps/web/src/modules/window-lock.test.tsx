import { compileSentence, type JsonObject } from '@qualitek/engine/records'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FormDefinition } from '../form/types.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import { useWindowLock } from './window-lock.ts'

// What locks an open window (decision 0031, K70), asked with the sentence of a real form: the ready packages have one,
// and its fields are chosen from lists somebody can change while the window is open.

const PACKAGES = join(import.meta.dirname, '../../../../packages')
type Part = Readonly<Record<string, Readonly<Record<string, object>> | undefined>>
const parts = readdirSync(PACKAGES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
  .flatMap(({ name }) =>
    readdirSync(join(PACKAGES, name))
      .filter((file) => file.endsWith('.json'))
      .map((file) => JSON.parse(readFileSync(join(PACKAGES, name, file), 'utf8')) as Part),
  )
const together = (key: string): Record<string, object> =>
  Object.assign({}, ...parts.map((part) => part[key] ?? {})) as Record<string, object>

interface Item {
  readonly id: string
  readonly label: Readonly<Record<string, string>>
  readonly short?: object
  readonly active?: boolean
}
const DOCUMENT = {
  project: { languages: ['tr', 'en'] },
  ...Object.fromEntries(
    ['option_lists', 'record_types', 'views'].map((key) => [key, together(key)]),
  ),
} as unknown as {
  readonly option_lists: Readonly<Record<string, { readonly items: readonly Item[] }>>
  readonly record_types: Readonly<
    Record<
      string,
      {
        readonly fields: Readonly<
          Record<string, { type: string; options?: string; label: Item['label'] }>
        >
      }
    >
  >
  readonly views: Readonly<Record<string, { readonly record_type: string }>>
}
const [viewId, view] = Object.entries(DOCUMENT.views).find(([, one]) => 'reads_as' in one) ?? ['']
const type = DOCUMENT.record_types[view?.record_type ?? '']
const chosen = Object.entries(type?.fields ?? {}).filter(([, { options }]) => options !== undefined)
const used = new Set(chosen.map(([, { options }]) => options))

/** The form of that view, as the options of its lists are by now. */
function formWith(change: (items: readonly Item[]) => readonly Item[]): FormDefinition {
  const lists = Object.fromEntries(
    Object.entries(DOCUMENT.option_lists).map(([id, list]) => [
      id,
      // One that has a box for each of its options takes no more of them: only its names change (K60).
      { ...list, items: used.has(id) ? change(list.items) : list.items },
    ]),
  )
  const document = { ...DOCUMENT, option_lists: lists } as unknown as JsonObject
  return {
    ...TARIFF,
    sentence: compileSentence(document, viewId),
    sections: [
      {
        fields: chosen.map(([path, { label, options }]) => ({
          ...{ path, label },
          rule: {
            ...{ type: 'choice', required: false, many: true },
            options: (lists[options ?? '']?.items ?? []).map(({ active = true, ...item }) => ({
              ...item,
              active,
            })),
          },
        })),
      },
    ],
  } as unknown as FormDefinition
}
const DRAWN = formWith((items) => items)

function lockOf(now: unknown, drawn: unknown = DRAWN): string {
  const opening = { drawn }
  function Window(): string {
    return useWindowLock(opening, now, false) ?? 'goes on'
  }
  return renderToStaticMarkup(<Window />)
}

describe('an open window over a real form', () => {
  it('has a sentence with the names of options in it', () => {
    expect(chosen.length).toBeGreaterThan(1)
    expect(JSON.stringify(DRAWN.sentence)).toContain('"names":[{"id"')
  })

  it.each<readonly [string, (items: readonly Item[]) => readonly Item[]]>([
    [
      'added',
      (items) => [...items, { id: 'option_0a1b2c3d4e5f', label: { tr: 'Yeni', en: 'New' } }],
    ],
    ['turned off', (items) => items.map((one, at) => (at === 0 ? { ...one, active: false } : one))],
    [
      'renamed, without the short name',
      (items) => items.map(({ id }) => ({ id, label: { tr: 'X', en: 'X' } })),
    ],
  ])('goes on when options are %s', (_what, change) => {
    const now = formWith(change)
    expect(JSON.stringify(now)).not.toBe(JSON.stringify(DRAWN))
    expect(lockOf(now)).toBe('goes on')
  })

  it('is locked when its sentence needs other fields, or a list is another field’s', () => {
    const { sentence, sections } = DRAWN
    const other = JSON.parse(
      JSON.stringify(sentence).replace(/"names":\["([a-z_]+)"/, '"names":["other_$1"'),
    ) as unknown
    expect(other).not.toEqual(sentence)
    expect(lockOf({ ...DRAWN, sentence: other })).toBe('changed')
    const fields = sections[0]?.fields.slice(1)
    expect(lockOf({ ...DRAWN, sections: [{ fields }] })).toBe('changed')
  })

  // Decision 0031, 6b-5 (K87): the heading of a place, and a field that is added to a group.
  it('goes on when a place or its heading is called something else, and is locked when a box comes or goes', () => {
    const boxes = (heading: string, ...more: readonly string[]): unknown => ({
      ...DRAWN,
      sections: [
        {
          label: { tr: heading },
          fields: ['crew', ...more].map((path) => ({
            ...{ path, item: 'day', label: { tr: `${heading}, ${path}` } },
            rule: { type: 'text', required: false },
          })),
        },
      ],
    })
    expect(lockOf(boxes('Gece'), boxes('Gündüz'))).toBe('goes on')
    expect(lockOf(boxes('Gündüz', 'field_0a1b2c3d4e5f'), boxes('Gündüz'))).toBe('changed')
    expect(lockOf(boxes('Gündüz'), boxes('Gündüz', 'field_0a1b2c3d4e5f'))).toBe('changed')
  })

  it('is closed when the place it was opened from is gone', () => {
    const write = { field: 'crew', slot: 2, link: true, required: false, opens: DRAWN }
    expect(lockOf({ ...write }, write)).toBe('goes on')
    expect(lockOf(null, write)).toBe('closed')
  })
})
