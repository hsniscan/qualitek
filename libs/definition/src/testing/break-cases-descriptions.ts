/** Break cases of the description of a view: what the section is for, short and in every language of the project. */
import { at, e } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'

const describeIt = (d: Obj, tr: string, en?: string): void => {
  at(d, 'views.weld_log_grid')['description'] = en === undefined ? { tr } : { tr, en }
}

export const DESCRIPTION_CASES: readonly DefinitionCase[] = [
  {
    id: 'm1_view_description_too_long',
    description: 'the Turkish description of weld_log_grid has 301 characters',
    apply: (d) => {
      describeIt(d, 'x'.repeat(301), 'x')
    },
    expect: e(
      'schema.maxLength',
      'views/weld_log_grid/description/tr',
      'views/weld_log_grid/description/tr:',
    ),
  },
  {
    id: 'm2_view_description_language',
    description: 'the description of weld_log_grid has no English text',
    apply: (d) => {
      describeIt(d, 'x')
    },
    expect: e(
      'label_missing_language',
      '$.views.weld_log_grid.description',
      "$.views.weld_log_grid.description: missing label language(s) ['en']",
    ),
  },
  {
    id: 'm3_view_description_empty',
    description: 'the English description of weld_log_grid is empty',
    apply: (d) => {
      describeIt(d, 'x', '')
    },
    expect: e(
      'schema.minLength',
      'views/weld_log_grid/description/en',
      "views/weld_log_grid/description/en: '' should be non-empty",
    ),
  },
]

/** The longest text, also with a letter that is two units in JavaScript; and a view without one. */
export const okViewDescription = (d: Obj): void => {
  describeIt(d, '\u{1f529}'.repeat(300), 'x'.repeat(300))
  Reflect.deleteProperty(at(d, 'views.ndt_log_grid'), 'description')
}
