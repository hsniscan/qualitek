/**
 * The base of an install patch (decision 0012 §4): the empty definition a first install starts from. Optional
 * sections the schema does not require (project.groupings, project.lists) are absent; a definition holding them
 * gets them with 'add'. The base does not pass the validator and is never stored; it is only a base.
 */
import { deepFreeze } from '../json/freeze.ts'
import type { JsonObject } from '../json/value.ts'

export const EMPTY_INSTALL_BASE: JsonObject = deepFreeze({
  schema_version: 1,
  project: { name: '', languages: [], parties: [], packages: {}, settings: {} },
  modules: {},
  option_lists: {},
  record_types: {},
  workflows: {},
  rules: [],
  metrics: {},
  views: {},
  imports: {},
  templates: {},
  scene: { sources: [], layers: [] },
  roles: {},
  schedules: [],
  data_sources: [],
})
