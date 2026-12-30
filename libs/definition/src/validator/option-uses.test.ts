// What names an option is noted while the definition is validated, and noting it adds no error (decision 0031, 6b-4).
// Every place it can stand in is tried in libs/engine/tests/tables/option-places.test.ts.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import type { JsonObject } from '../json/value.ts'
import { composeSkeletonFile } from '../node/index.ts'
import { at, savedFilter } from '../testing/break-case-helpers.ts'
import type { Obj } from '../testing/break-case-helpers.ts'
import { optionUses, validateDefinition } from '../validate.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
let base: JsonObject
beforeAll(() => {
  base = composeSkeletonFile(join(ROOT, 'packages', 'example.project.json'), {
    packagesDir: join(ROOT, 'packages'),
  })
})
const changed = (change: (d: Obj) => void): JsonObject => {
  const d = structuredClone(base) as Obj
  change(d)
  return d as JsonObject
}
const inFilter = (d: JsonObject): readonly string[] =>
  optionUses(d)
    .filter(({ where }) => where.startsWith('views.weld_log_grid.saved_filters'))
    .map(({ list, option }) => `${list}.${option}`)

describe('the options a definition names', () => {
  it('are of a list and in it; what is compared with another field is none', () => {
    for (const { where, list, option } of optionUses(base)) {
      const items = at(base, `option_lists.${list}`)['items'] as { id: string }[]
      expect(
        items.map(({ id }) => id),
        where,
      ).toContain(option)
    }
    const before = inFilter(base)
    const compared = changed((d) => {
      savedFilter(d, { field: 'weld_type', is: 'this.location' })
    })
    expect(inFilter(compared)).toEqual(before)
  })

  it('a value no list has is noted by nothing, and what was valid stays so', () => {
    const odd = changed((d) => {
      at(d, 'record_types.weld.fields')['kinds'] = {
        ...{ type: 'choice', many: true, options: 'weld_types', label: { tr: 'x', en: 'x' } },
      }
      at(d, 'record_types.weld.fields')['beside'] = {
        ...{ type: 'text', label: { tr: 'x', en: 'x' } },
        visible_when: { field: 'kinds', shares: ['bw', 'no_such'] },
      }
    })
    expect(validateDefinition(odd)).toEqual([])
    const where = 'record_types.weld.fields.beside.visible_when.shares'
    expect(optionUses(odd).filter((one) => one.where === where)).toEqual([
      { where, list: 'weld_types', option: 'bw' },
    ])
  })

  it('a default that is a setting is said once, whatever the field takes', () => {
    const wrong = changed((d) => {
      at(d, 'record_types.weld.fields.weld_type')['default'] = 'settings.no_such'
    })
    expect(validateDefinition(wrong).map(({ code }) => code)).toEqual(['default_is_setting'])
  })
})
