/**
 * Compose scenarios on small packages, covering compose.py's merge rules and its error cases. Used by
 * compose.test.ts (expected problem lines, taken from tools/compose.py) and by the parity check, which writes each
 * scenario to disk and runs both implementations on it.
 */

export type Files = Readonly<Record<string, unknown>>

export interface ComposeCase {
  readonly id: string
  /** Package folders: id -> file name -> JSON value (a string is written as is). */
  readonly packages: Readonly<Record<string, Files>>
  /** Packages to install (the skeleton's 'packages'). */
  readonly requested: readonly string[]
  /** Skeleton override (default: a valid skeleton listing `requested`). */
  readonly skeleton?: unknown
  /** Problem lines with paths relative to the packages folder written as '<pk>' and the skeleton as '<sk>'. */
  readonly problems: readonly string[]
}

const L = { tr: 'x', en: 'x' }

export function skeletonFor(requested: readonly string[]): Record<string, unknown> {
  return {
    schema_version: 1,
    project: { name: 'T', languages: ['tr', 'en'], parties: [] },
    scene: { origin: { e: 0.0 } },
    packages: requested,
  }
}

function header(
  id: string,
  requires: Record<string, string> = {},
  extra: object = {},
  version = '1.0.0',
): object {
  return { package: { id, label: L, version, kind: 'discipline', requires }, roles: {}, ...extra }
}

function moduleFile(pid: string, mid: string, parts: object = {}, requires: string[] = []): object {
  return { modules: { [mid]: { label: L, package: pid, order: 1, requires, menu: [] } }, ...parts }
}

const ROLE = {
  label: L,
  package: 'a',
  party_scope: 'all',
  modules: ['ma'],
  records: { ta: ['read'] },
  definition: 'none',
  ai_spend: false,
}

const A: Files = {
  'package.json': header('a', {}, { roles: { r1: ROLE } }),
  'ma.json': moduleFile('a', 'ma', {
    record_types: { ta: { label: L, module: 'ma', fields: { f1: { type: 'text', label: L } } } },
    views: {
      ta_grid: { module: 'ma', label: L, type: 'grid', record_type: 'ta', columns: ['f1'] },
      ta_form: {
        module: 'ma',
        label: L,
        type: 'form',
        record_type: 'ta',
        sections: [{ fields: ['f1'] }],
      },
    },
  }),
}

function b(extra: object = {}, headerExtra: object = {}): Files {
  return {
    'package.json': header('b', { a: '1' }, headerExtra),
    'mb.json': moduleFile('b', 'mb', extra, ['ma']),
  }
}

const EXTENSIONS = {
  extend_record_types: [
    {
      record_type: 'ta',
      module: 'mb',
      fields: { g1: { type: 'number', label: L, unit: 'mm', default: 0.0 } },
      add_to_views: ['ta_grid', 'ta_form'],
      add_to_filters: ['ta_grid'],
    },
    {
      record_type: 'ta',
      module: 'mb',
      fields: { g2: { label: L, type: 'text', module: 'ignored' } },
      add_to_views: ['ta_grid'],
    },
  ],
}
const ROLE_GRANT = {
  extend_roles: [{ role: 'r1', modules: ['mb'], hidden_fields: { ta: ['g1'] } }],
}

export const COMPOSE_CASES: readonly ComposeCase[] = [
  {
    id: 'ok_extensions',
    packages: { a: A, b: b(EXTENSIONS, ROLE_GRANT) },
    requested: ['b', 'a'],
    problems: [],
  },
  {
    id: 'extension_problems',
    packages: {
      a: A,
      b: b({
        extend_record_types: [
          { record_type: 'zz', module: 'mb', fields: { z: { type: 'text', label: L } } },
          { record_type: 'ta', module: 'mb', fields: { f1: { type: 'text', label: L } } },
          {
            record_type: 'ta',
            module: 'mb',
            fields: { g: { type: 'text', label: L } },
            add_to_views: ['nope', 'ta_form'],
            add_to_filters: ['ta_form', 'other'],
          },
        ],
      }),
    },
    requested: ['a', 'b'],
    problems: [
      "package 'b': extend_record_types[0]: record type 'zz' is not installed",
      "package 'b': extend_record_types[1]: fields ['f1'] already exist on 'ta' (extensions may only add)",
      "package 'b': extend_record_types[2]: add_to_filters view 'other' must also be listed in add_to_views",
      "package 'b': extend_record_types[2]: add_to_views names unknown view 'nope'",
      "package 'b': extend_record_types[2]: add_to_filters needs a grid view, 'ta_form' is 'form'",
    ],
  },
  {
    id: 'extension_field_partly_exists',
    packages: {
      a: A,
      b: b({
        extend_record_types: [
          {
            record_type: 'ta',
            module: 'mb',
            fields: { g: { type: 'text', label: L }, f1: { type: 'text', label: L } },
          },
        ],
      }),
    },
    requested: ['a', 'b'],
    problems: [
      "package 'b': extend_record_types[0]: fields ['f1'] already exist on 'ta' (extensions may only add)",
    ],
  },
  {
    id: 'role_extension_problems',
    packages: {
      a: A,
      b: b(
        {},
        {
          extend_roles: [
            { role: 'ghost', modules: ['mb'] },
            { role: 'r1', modules: ['ma'], records: { ta: ['read'] } },
            { role: 'r1', hidden_fields: { zz: ['x'], ta: ['f1'] } },
          ],
        },
      ),
    },
    requested: ['a', 'b'],
    problems: [
      "package 'b': extend_roles[0] (ghost): role is not installed",
      "package 'b': extend_roles[1] (r1): modules ['ma'] are not modules of 'b'",
      "package 'b': extend_roles[1] (r1): records ['ta'] are not record types of 'b'",
      "package 'b': extend_roles[2] (r1): hidden_fields names unknown record type 'zz'",
      "package 'b': extend_roles[2] (r1): hidden field 'ta.f1' is not a field owned by this package",
    ],
  },
  {
    id: 'requirement_missing',
    packages: { a: A, b: b() },
    requested: ['b'],
    problems: ["package 'b' requires 'a', which is not being installed"],
  },
  {
    id: 'major_mismatch',
    packages: {
      a: { ...A, 'package.json': header('a', {}, { roles: { r1: ROLE } }, '2.0.0') },
      b: b(),
    },
    requested: ['a', 'b'],
    problems: ["package 'b' requires 'a' major version 1, found 2.0.0"],
  },
  {
    id: 'folder_missing',
    packages: { a: A },
    requested: ['a', 'zz'],
    problems: ["package 'zz': folder <pk>/zz not found"],
  },
  {
    id: 'header_missing',
    packages: { a: { 'ma.json': A['ma.json'] } },
    requested: ['a'],
    problems: ["package 'a': package.json missing in <pk>/a"],
  },
  {
    id: 'file_content',
    packages: {
      a: {
        'package.json': { ...header('a'), views: {} },
        'ma.json': { ...moduleFile('a', 'mb'), roles: {} },
        'notes.txt': 'not json',
      },
    },
    requested: ['a'],
    problems: [
      "a/package.json: may hold only package, roles, extend_roles (found ['views'])",
      "a/ma.json: must define exactly module 'ma' (found ['mb'])",
    ],
  },
  {
    id: 'module_file_header_parts',
    packages: {
      a: {
        'package.json': header('a'),
        'ma.json': { ...moduleFile('a', 'ma'), package: { id: 'a' } },
      },
    },
    requested: ['a'],
    problems: [
      'a/ma.json: package, roles and extend_roles belong in package.json',
      "a/ma.json: 'package' header may appear only in package.json",
      "[schema] package 'a': package: 'version' is a required property",
      "[schema] package 'a': package: 'label' is a required property",
      "[schema] package 'a': package: 'kind' is a required property",
      "[schema] package 'a': package: 'requires' is a required property",
    ],
  },
  {
    id: 'merge_collisions',
    packages: {
      a: {
        'package.json': header('a'),
        'ma.json': moduleFile('a', 'ma', {
          views: { v: {} },
          workflows: { w: {}, inspection_plans: [] },
          rules: [],
        }),
        'mb.json': {
          ...moduleFile('a', 'mb'),
          views: { v: {} },
          workflows: { w: {} },
          scene: { layers: [], ground: 1 },
          oddity: 1,
        },
      },
    },
    requested: ['a'],
    problems: [
      'a/mb.json: views.v already defined in a/ma.json',
      'a/mb.json: workflows.w already defined in a/ma.json',
      "a/mb.json: unknown top-level key 'oddity'",
      "[schema] package 'a': scene: Additional properties are not allowed ('ground' was unexpected)",
      "[schema] package 'a': views/v: 'type' is a required property",
      "[schema] package 'a': views/v: 'label' is a required property",
      "[schema] package 'a': views/v: 'module' is a required property",
      "[schema] package 'a': views/v: 'record_type' is a required property",
      "[schema] package 'a': views/v: 'columns' is a required property",
      "[schema] package 'a': views/v: 'record_type' is a required property",
      "[schema] package 'a': views/v: 'sections' is a required property",
      "[schema] package 'a': views/v: 'record_type' is a required property",
      "[schema] package 'a': views/v: 'workflow' is a required property",
      "[schema] package 'a': views/v: 'step' is a required property",
      "[schema] package 'a': views/v: 'parts' is a required property",
      "[schema] package 'a': views/v: 'cell' is a required property",
      "[schema] package 'a': workflows/w: 'label' is a required property",
      "[schema] package 'a': workflows/w: 'module' is a required property",
      "[schema] package 'a': workflows/w: 'record_type' is a required property",
      "[schema] package 'a': workflows/w: 'state_field' is a required property",
      "[schema] package 'a': workflows/w: 'steps' is a required property",
    ],
  },
  {
    id: 'invalid_json',
    packages: { a: { 'package.json': header('a'), 'ma.json': '{"a": 1,}' } },
    requested: ['a'],
    problems: [
      '<pk>/a/ma.json: invalid JSON (Illegal trailing comma before end of object: line 1 column 8 (char 7))',
    ],
  },
  {
    id: 'not_object',
    packages: { a: { 'package.json': header('a'), 'ma.json': '[]' } },
    requested: ['a'],
    problems: [
      'a/ma.json: top level must be an object',
      "[schema] package 'a': $: 'modules' is a required property",
    ],
  },
  {
    id: 'ownership',
    packages: {
      a: {
        'package.json': {
          package: { id: 'zz', label: L, version: '1.0.0', kind: 'discipline', requires: {} },
          roles: { r: { ...ROLE, package: 'other', modules: [] } },
        },
        'ma.json': {
          modules: { ma: { label: L, package: 'other', order: 1, requires: [], menu: [] } },
          option_lists: { o: { module: 'mx', label: L, items: [{ id: 'i', label: L }] } },
          extend_record_types: [
            { record_type: 't', module: 'mx', fields: { z: { type: 'text', label: L } } },
          ],
        },
      },
    },
    requested: ['a'],
    problems: [
      "package 'a': header id is 'zz'",
      "package 'a': module 'ma' names package 'other'",
      "package 'a': option_lists.o names module 'mx', not a module of this package",
      "package 'a': role 'r' names package 'other'",
      "package 'a': extend_record_types[0].module 'mx' is not a module of this package",
    ],
  },
  {
    id: 'id_collision',
    packages: {
      a: A,
      b: b({
        views: {
          ta_grid: { module: 'mb', label: L, type: 'grid', record_type: 'ta', columns: ['f1'] },
        },
      }),
    },
    requested: ['a', 'b'],
    problems: ["id collision: views.ta_grid from package 'b' already installed by package 'a'"],
  },
  {
    id: 'custom_field_in_package',
    packages: {
      a: {
        'package.json': A['package.json'],
        'ma.json': moduleFile('a', 'ma', {
          option_lists: { kinds: { label: L, module: 'ma', items: [{ id: 'k1', label: L }] } },
          record_types: {
            ta: {
              label: L,
              module: 'ma',
              // only a name: it says nothing of the field
              fields: {
                custom: { type: 'text', label: L },
                f1: { type: 'text', label: L, custom: true },
                many: {
                  type: 'link',
                  to: 'ta',
                  many: true,
                  label: L,
                  through: { share: { type: 'number', label: L, custom: true } },
                },
              },
              field_groups: {
                g: {
                  label: L,
                  repeat_over: 'kinds',
                  fields: { x: { type: 'date', label: L, custom: true } },
                },
              },
            },
          },
        }),
      },
    },
    requested: ['a'],
    problems: [
      'record_types.ta.field_groups.g.fields.x',
      'record_types.ta.fields.f1',
      'record_types.ta.fields.many.through.share',
    ].map(
      (where) =>
        `package 'a': ${where}: 'custom' marks a field added in a project; a package cannot carry it`,
    ),
  },
  {
    id: 'custom_field_in_extension',
    packages: {
      a: A,
      b: b({
        extend_record_types: [
          {
            record_type: 'ta',
            module: 'mb',
            fields: { g1: { type: 'boolean', label: L, custom: true } },
          },
        ],
      }),
    },
    requested: ['a', 'b'],
    problems: [
      "package 'b': extend_record_types[0].fields.g1: 'custom' marks a field added in a project; a package cannot carry it",
    ],
  },
  {
    id: 'custom_list_in_package',
    packages: {
      a: {
        'package.json': A['package.json'],
        'ma.json': moduleFile('a', 'ma', {
          option_lists: {
            // only a name: it says nothing of the list
            custom: { label: L, module: 'ma', items: [{ id: 'k1', label: L }] },
            kinds: { label: L, module: 'ma', custom: true, items: [{ id: 'k1', label: L }] },
          },
        }),
      },
    },
    requested: ['a'],
    problems: [
      "package 'a': option_lists.kinds: 'custom' marks a list added in a project; a package cannot carry it",
    ],
  },
  {
    id: 'archived_fields_in_package',
    packages: {
      a: {
        'package.json': A['package.json'],
        'ma.json': moduleFile('a', 'ma', {
          record_types: {
            // only a name: nothing was taken away
            ta: {
              ...{ label: L, module: 'ma' },
              fields: { archived_fields: { type: 'text', label: L } },
            },
            tb: {
              ...{ label: L, module: 'ma', fields: { f1: { type: 'text', label: L } } },
              archived_fields: {
                f2: { field: { type: 'text', label: L, custom: true }, places: [], roles: {} },
              },
            },
            tc: {
              ...{ label: L, module: 'ma', fields: { f1: { type: 'text', label: L } } },
              archived_fields: {},
            },
          },
        }),
      },
    },
    requested: ['a'],
    problems: [
      "package 'a': record_types.tb.archived_fields.f2.field: 'custom' marks a field added in a project; a package cannot carry it",
      ...['tb', 'tc'].map(
        (type) =>
          `package 'a': record_types.${type}: 'archived_fields' holds fields removed in a project; a package cannot carry it`,
      ),
    ],
  },
  {
    id: 'layout_in_package',
    packages: {
      a: {
        'package.json': A['package.json'],
        'ma.json': moduleFile('a', 'ma', {
          record_types: {
            ta: { label: L, module: 'ma', fields: { layout: { type: 'text', label: L } } },
          },
          views: {
            // only names: nothing is arranged
            layout: {
              ...{ module: 'ma', label: L, type: 'grid' },
              record_type: 'ta',
              columns: ['layout'],
            },
            ta_grid: {
              ...{ module: 'ma', label: L, type: 'grid', record_type: 'ta', columns: ['layout'] },
              layout: { id: '3f9a0c71be24', order: [], hidden: [] },
            },
          },
        }),
      },
    },
    requested: ['a'],
    problems: [
      "package 'a': views.ta_grid: 'layout' is how a table was arranged in a project; a package cannot carry it",
    ],
  },
  {
    id: 'card_layout_in_package',
    packages: {
      a: {
        'package.json': A['package.json'],
        'ma.json': moduleFile('a', 'ma', {
          record_types: {
            // only a name: nothing is arranged
            card_layout: {
              ...{ label: L, module: 'ma' },
              fields: { card_layout: { type: 'text', label: L } },
            },
            tb: {
              ...{ label: L, module: 'ma', fields: { f1: { type: 'text', label: L } } },
              card_layout: { tabs: [], hidden: [] },
            },
          },
        }),
      },
    },
    requested: ['a'],
    problems: [
      "package 'a': record_types.tb: 'card_layout' is how a card was arranged in a project; a package cannot carry it",
    ],
  },
  {
    id: 'cycle',
    packages: {
      a: { ...A, 'package.json': header('a', { b: '1' }, { roles: { r1: ROLE } }) },
      b: b(),
    },
    requested: ['a', 'b'],
    problems: ['package dependency cycle: a -> b -> a'],
  },
  {
    id: 'skeleton_problems',
    packages: { a: A },
    requested: ['a'],
    skeleton: {
      project: { name: '', languages: ['tr'], extra: 1 },
      packages: ['a', 'a'],
      scene: { sky: 1 },
      more: 1,
    },
    problems: [
      '<sk>: project.name and project.languages are required',
      "<sk>: 'packages' lists a package twice",
      "<sk>: unknown top-level keys ['more']",
      "<sk>: project may hold only name, languages, parties (found ['extra'])",
      '<sk>: scene may hold only origin and ground',
    ],
  },
]
