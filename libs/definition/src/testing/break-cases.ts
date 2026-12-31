/**
 * The break cases of tools/break_tests.py, written for the TypeScript side (used by break-cases.test.ts and by the
 * parity check, which requires the two id lists to be equal). Each definition case changes a copy of the composed
 * example definition; each expectation names the stable error `code` and its location `where`, plus the Python
 * test's message fragment.
 */
import { at, e, LABEL, list } from './break-case-helpers.ts'
import type { DefinitionCase, Obj, PackageCase, RawCase } from './break-case-helpers.ts'
import {
  LIMIT_CASES,
  POSITIVE_CASES as OTHER_POSITIVE_CASES,
  ROLLUP_CASES,
} from './break-cases-checks.ts'
import { OWNERSHIP_CASES, VIEW_CASES } from './break-cases-ownership.ts'
import { ARCHIVED_CASES } from './break-cases-archived.ts'
import { CARD_LAYOUT_CASES } from './break-cases-card-layout.ts'
import { CELL_ENTRY_CASES } from './break-cases-cell-entry.ts'
import { CUSTOM_LIST_CASES } from './break-cases-custom-lists.ts'
import { DESCRIPTION_CASES } from './break-cases-descriptions.ts'
import { LAYOUT_CASES } from './break-cases-layout.ts'
import { PLACE_CASES } from './break-cases-places.ts'
import { LIST_CASES } from './break-cases-lists.ts'
import { LOOKUP_CASES } from './break-cases-lookups.ts'
import { READING_CASES } from './break-cases-readings.ts'
import { SLOT_CASES } from './break-cases-slots.ts'
import { UPLOAD_CASES, UPLOAD_POSITIVE_CASES } from './break-cases-uploads.ts'
import { WRITE_CASES } from './break-cases-writes.ts'

export { at, list }
export type { DefinitionCase, Expect, Obj, PackageCase, RawCase } from './break-case-helpers.ts'

export const DEFINITION_CASES: readonly DefinitionCase[] = [
  ...OWNERSHIP_CASES,
  ...VIEW_CASES,
  ...ROLLUP_CASES,
  ...LIMIT_CASES,
  ...SLOT_CASES,
  ...PLACE_CASES,
  ...DESCRIPTION_CASES,
  ...LOOKUP_CASES,
  ...READING_CASES,
  ...WRITE_CASES,
  ...LIST_CASES,
  ...CELL_ENTRY_CASES,
  ...ARCHIVED_CASES,
  ...LAYOUT_CASES,
  ...CUSTOM_LIST_CASES,
  ...UPLOAD_CASES,
  ...CARD_LAYOUT_CASES,
]

export const POSITIVE_CASES: readonly DefinitionCase[] = [
  ...OTHER_POSITIVE_CASES,
  ...UPLOAD_POSITIVE_CASES,
]

// ----------------------------------------------------------------------------- raw-file cases
export const RAW_CASES: readonly RawCase[] = [
  {
    id: 'raw_duplicate_key',
    text: '{"schema_version": 1, "schema_version": 1}',
    expect: e('load.invalid_json', '<file>', "invalid JSON (duplicate key(s) ['schema_version'])"),
  },
  {
    id: 'raw_malformed',
    text: '{"schema_version": 1,',
    expect: e('load.invalid_json', '<file>', 'invalid JSON'),
  },
  {
    id: 'raw_not_object',
    text: '[1, 2]',
    expect: e('load.not_object', '', 'top level must be a JSON object'),
  },
  { id: 'raw_missing', expect: e('load.unreadable', '<file>', 'cannot read file') },
]

// ----------------------------------------------------------------------------- package-folder cases
function editJson(change: (d: Obj) => void): (text: string) => string {
  return (text) => {
    const d = JSON.parse(text) as Obj
    change(d)
    return JSON.stringify(d)
  }
}

const P = (pid: string, ext: number): string =>
  `package '${pid}': extend_record_types[${String(ext)}]`

export const PACKAGE_CASES: readonly PackageCase[] = [
  {
    id: 'p1',
    description: 'welding requires package tank, which does not exist',
    pid: 'welding',
    file: 'welding/package.json',
    change: editJson((d) => {
      at(d, 'package.requires')['tank'] = '1'
    }),
    expect: e(
      'package.requirement_missing',
      '',
      "package 'welding' requires 'tank', which is not being installed",
    ),
  },
  {
    id: 'p2',
    description: 'welding defines view ncr_grid, already defined by core',
    pid: 'welding',
    file: 'welding/wpqt.json',
    change: editJson((d) => {
      at(d, 'views')['ncr_grid'] = { ...(Object.values(at(d, 'views'))[0] as Obj) }
    }),
    expect: e(
      'package.id_collision',
      '',
      "id collision: views.ncr_grid from package 'welding' already installed by package 'core'",
    ),
  },
  {
    id: 'p3',
    description: "piping's ncr extension redefines ncr.description",
    pid: 'piping',
    file: 'piping/isometrics.json',
    change: editJson((d) => {
      at(d, 'extend_record_types.0.fields')['description'] = { type: 'text', label: LABEL }
    }),
    expect: e(
      'package.extension_field_exists',
      P('piping', 7),
      "fields ['description'] already exist on 'ncr' (extensions may only add)",
    ),
  },
  {
    id: 'p4',
    description: 'core requires welding which requires core',
    pid: 'welding',
    file: 'core/package.json',
    change: editJson((d) => {
      at(d, 'package.requires')['welding'] = '1'
    }),
    expect: e('package.dependency_cycle', '', 'package dependency cycle:'),
  },
  {
    id: 'p5',
    description: 'piping requires core 2, core is 1.2.1',
    pid: 'piping',
    file: 'piping/package.json',
    change: editJson((d) => {
      at(d, 'package.requires')['core'] = '2'
    }),
    expect: e(
      'package.major_mismatch',
      '',
      "package 'piping' requires 'core' major version 2, found 1.2.1",
    ),
  },
  {
    id: 'p6',
    description: 'piping extend_roles grants core module ncr',
    pid: 'piping',
    file: 'piping/package.json',
    change: editJson((d) => {
      list(d, 'extend_roles.0.modules').push('ncr')
    }),
    expect: e(
      'package.role_extension_foreign_modules',
      "package 'piping': extend_roles[0] (project_manager)",
      "modules ['ncr'] are not modules of 'piping'",
    ),
  },
  {
    id: 'p7',
    description: 'welding extends piping record type weld',
    pid: 'piping',
    file: 'welding/welding_resources.json',
    change: editJson((d) => {
      list(d, 'extend_record_types').push({
        record_type: 'weld',
        module: 'welding_resources',
        fields: { welder_note: { type: 'text', label: LABEL } },
      })
    }),
    expect: e(
      'package.extension_not_required',
      P('welding', 2),
      "record type 'weld' belongs to package 'piping', which 'welding' does not require",
    ),
  },
  {
    id: 'p8',
    description: "core/site_data.json repeats the key 'views'",
    pid: 'core',
    file: 'core/site_data.json',
    change: (t) =>
      t
        .replace(/\r\n/g, '\n')
        .replace('{\n  "modules": {', '{\n  "views": {},\n  "views": {},\n  "modules": {'),
    expect: e(
      'load.invalid_json',
      '<file>',
      "site_data.json: invalid JSON (duplicate key(s) ['views'])",
    ),
  },
  {
    id: 'p9',
    description: 'core/site_data.json is a JSON list',
    pid: 'core',
    file: 'core/site_data.json',
    change: () => '[]',
    expect: e(
      'package.file_not_object',
      'core/site_data.json',
      'core/site_data.json: top level must be an object',
    ),
  },
  {
    id: 'p10',
    description: 'welding adds task.crew, a link with slots that does not say how many',
    pid: 'welding',
    file: 'welding/welding_resources.json',
    change: editJson((d) => {
      at(d, 'extend_record_types.0.fields')['crew'] = {
        label: LABEL,
        type: 'link',
        to: 'welder',
        many: true,
        slots: true,
      }
    }),
    expect: e(
      'link_slots_without_many_or_max',
      'record_types.task.fields.crew',
      "record_types.task.fields.crew: 'slots' needs many: true and max",
    ),
  },
]

/** Every case id, as in tools/break_tests.py (definition, raw, package and positive cases). */
export const ALL_CASE_IDS: readonly string[] = [
  ...DEFINITION_CASES.map((c) => c.id),
  ...RAW_CASES.map((c) => c.id),
  ...PACKAGE_CASES.map((c) => c.id),
  ...POSITIVE_CASES.map((c) => c.id),
]
