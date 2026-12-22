import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { click, input, setupDom, type } from '../test/harness.tsx'
import { DOC, field, projectRoles, roleDetails } from '../test/roles-fixtures.ts'
import { box, items, openRoles, unfold } from './test-support.ts'

// The most a project can have: 50 roles, and twice the tables of today's packages with 50 fields each.
// As in people-speed.test.tsx, jsdom only catches what grows out of hand; the times of decision 0009
// are measured in Chrome (decision 0014, "4-7").

const tr = messages.tr
setupDom()
const many = <T,>(count: number, make: (index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make(index))

const types = many(54, (t) => ({
  ...DOC,
  id: `type_${String(t)}`,
  label: { tr: `Tablo ${String(t)}`, en: `Table ${String(t)}` },
  module: `module_${String(t % 14)}`,
  fields: many(50, (f) => field(`f${String(f)}`, `Alan ${String(f)}`)),
}))
const modules = many(14, (m) => ({
  id: `module_${String(m)}`,
  label: { tr: `Bölüm ${String(m)}`, en: `Module ${String(m)}` },
}))
const everything = {
  ...roleDetails().grants,
  modules: modules.map(({ id }) => id),
  records: Object.fromEntries(types.map(({ id, actions }) => [id, actions])),
}
const roles = many(50, (r) =>
  roleDetails({
    id: `r${String(r)}`,
    label: { tr: `Rol ${String(r)}`, en: `Role ${String(r)}` },
    grants: everything,
    editableFields: {},
  }),
)

async function timed(what: string, limit: number, work: () => void | Promise<void>): Promise<void> {
  const from = performance.now()
  await work()
  const spent = performance.now() - from
  process.stdout.write(`[perf] ${what}: ${spent.toFixed(0)} ms (jsdom)\n`)
  expect(spent, what).toBeLessThan(limit)
}

describe('the largest project', () => {
  it('opens, takes a press and is searched without growing out of hand', async () => {
    await timed('50 roles, 54 tables, 2700 fields', 5_000, () =>
      openRoles({ roles: projectRoles({ modules, types, roles, startsHidden: {} }) }).then(
        () => undefined,
      ),
    )
    expect(items()).toHaveLength(50)
    await unfold('Bölüm 0: tablolar')
    await timed('opening the fields of a table', 2_000, () => unfold('Tablo 0'))
    await timed('one box', 1_500, () => click(box('Alan 7: görme')))
    await timed('an action in every table', 1_500, () =>
      click(box(tr.roles_action_export, tr.roles_bulk_heading)),
    )
    await timed('a search that finds every table', 5_000, () => {
      type(input(tr.roles_search_label), 'alan 49')
    })
    expect(box('Alan 49: görme').checked).toBe(true)
  }, 30_000)
})
