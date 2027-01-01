/**
 * The places of the schema where no option is named, by the part of a definition they are in ('-' is the part itself). A
 * new place is written here or in option-places.ts, by hand. A path can go through an option ('left.metal' of a group);
 * such a list has a column for each option and none of them can be closed.
 */
export const NO_OPTIONS: Readonly<Record<string, string>> = {
  condition: `
    all/* any/* each field not related where
  `,
  data_sources: `
    */fields/* */id */record_type
  `,
  expression: `
    - args/* cases/*/when metric
  `,
  field: `
    accept/* by columns/* columns/{keys} editable_by/* field formula from measure metric options
    order_by pattern replace_by/* roles/* rows/over summary/{keys} through/* through/{keys} to tolerance/column
    type unit visible_when where
  `,
  imports: `
    */approval_roles/* */columns/* */columns/{keys} */match/* */open/* */record_type
    */stand_in/* */stand_in/{keys} */submit_step/step */submit_step/workflow */then/import
    */then/link {keys}
  `,
  metrics: `
    */avg */count */count_distinct */formula */group_by/* */measure */ratio */ratio/den/count
    */ratio/den/count_distinct */ratio/den/measure */ratio/den/sum */ratio/den/where
    */ratio/num/count */ratio/num/count_distinct */ratio/num/measure */ratio/num/sum
    */ratio/num/where */record_type */sum */target/notify */unit */variants/*/avg */variants/*/count
    */variants/*/count_distinct */variants/*/formula */variants/*/measure */variants/*/ratio
    */variants/*/ratio/den/count */variants/*/ratio/den/count_distinct
    */variants/*/ratio/den/measure */variants/*/ratio/den/sum */variants/*/ratio/den/where
    */variants/*/ratio/num/count */variants/*/ratio/num/count_distinct
    */variants/*/ratio/num/measure */variants/*/ratio/num/sum */variants/*/ratio/num/where
    */variants/*/sum */variants/*/when */where {keys}
  `,
  modules: `
    */menu/* */requires/* {keys}
  `,
  option_lists: `
    */items/*/color */items/*/id {keys}
  `,
  project: `
    groupings/*/groups/*/id groupings/*/groups/*/when groupings/*/record_type groupings/{keys}
    languages/* lists/*/emails/* lists/*/roles/* lists/{keys} name packages/*/requires/*
    packages/*/requires/{keys} packages/{keys} parties/*/id settings/*/options settings/*/unit
    settings/{keys}
  `,
  recipients: `
    - *
  `,
  record_types: `
    */archived_fields/*/field */archived_fields/*/places/*/after */archived_fields/*/places/*/at/*
    */archived_fields/*/places/*/before */archived_fields/*/places/*/entry
    */archived_fields/*/places/*/key */archived_fields/*/roles/{keys} */archived_fields/{keys}
    */card_layout/hidden/* */card_layout/tabs/*/boxes/*/fields/* */card_layout/tabs/*/boxes/*/id
    */card_layout/tabs/*/id */decided_together/*/* */describe/* */field_groups/*/fields/* */field_groups/*/fields/{keys}
    */field_groups/*/repeat_over */field_groups/{keys} */fields/* */fields/{keys} */key/*
    */measures/* */measures/{keys} */parent */party_access/field */party_access/via/*/link/*
    */party_access/via/*/party */party_access/via/*/whole/fields/* */party_access/via/*/whole/link/*
    */party_access/via/*/whole/party */party_field {keys}
  `,
  roles: `
    */hidden_fields/*/* */hidden_fields/{keys} */modules/* */readonly_fields/*/*
    */readonly_fields/{keys} */records/{keys} */visible_fields/*/* */visible_fields/{keys} {keys}
  `,
  rules: `
    */check */do/*/assign */do/*/candidates/record_type */do/*/candidates/where */do/*/collect
    */do/*/create */do/*/notify/to */do/*/prefer/* */do/*/row/* */do/*/row/{keys} */do/*/set
    */do/*/source_field */do/*/target_field */do/*/task/record_type */do/*/task/values/{keys}
    */do/*/values/{keys} */exception_field */id */library */lookup/match/* */lookup/match/*/field
    */lookup/match/*/from */lookup/match/*/in */lookup/match/*/to */lookup/table */on/*
    */record_type */when
  `,
  scene: `
    ground/image layers/*/color_by layers/*/id layers/*/palette layers/*/scale/*/color
    layers/*/target layers/*/visible_when sources/*/from sources/*/id sources/*/objects/*/match/*
    sources/*/objects/*/record_type sources/*/objects/{keys}
  `,
  schedules: `
    */at */do/analysis */do/archive_to */do/inputs/* */do/notify/queue */do/notify/to */do/rule
    */do/send/template */do/send/to */every */id
  `,
  templates: `
    */bindings/* */bindings/{keys} */file */parts/*/files */parts/*/template */record_type
    */tables/*/anchor */tables/*/columns/* */tables/*/rows */where {keys}
  `,
  'views:dashboard': `
    */description/* */description/{keys} */extensions/*/fields/* */extensions/*/filters/*
    */filters/* */parts/*/group_by/* */parts/*/metric */parts/*/period */type
  `,
  'views:detail': `
    */cards/* */description/* */description/{keys} */extensions/*/fields/* */extensions/*/filters/*
    */header/* */record_type */sections/*/fields/* */type
  `,
  'views:form': `
    */description/* */description/{keys} */extensions/*/fields/* */extensions/*/filters/*
    */reads_as/parts/*/empty/* */reads_as/parts/*/empty/{keys} */reads_as/parts/*/texts/*/*
    */reads_as/parts/*/texts/*/{keys} */reads_as/values/*/group */reads_as/values/*/texts/*/*
    */reads_as/values/*/texts/*/{keys} */record_type */sections/*/fields/* */type
  `,
  'views:grid': `
    */actions/* */columns/* */columns/*/group */columns/*/summary/* */description/*
    */description/{keys} */export/* */extensions/*/fields/* */extensions/*/filters/* */filters/*
    */frozen/* */imports/* */layout/hidden/* */layout/id */layout/order/* */new_row/carry/*
    */new_row/carry/*/field */new_row/carry/*/with/* */new_row/carry/*/with/*/field
    */new_row/carry/*/with/*/from */new_row/next */record_type */saved_filters/*/where */sort/*
    */type */where
  `,
  'views:matrix': `
    */cell */cell/metric */columns */description/* */description/{keys} */extensions/*/fields/*
    */extensions/*/filters/* */record_type */rows */type */workflow
  `,
  'views:plan': `
    */description/* */description/{keys} */extensions/*/fields/* */extensions/*/filters/* */image
    */record_type */type
  `,
  'views:queue': `
    */columns/* */description/* */description/{keys} */editable/* */extensions/*/fields/*
    */extensions/*/filters/* */step */type */workflow
  `,
  'views:scene': `
    */default_layer */description/* */description/{keys} */extensions/*/fields/*
    */extensions/*/filters/* */layers/* */type
  `,
  workflows: `
    */guards/*/to */guards/*/when */held_by/field */held_by/options */record_type */revoke_roles/*
    */state_field */states/* */states/*/approve_roles/* */states/*/color */states/*/id
    */states/*/submit_roles/* */steps/*/approve_roles/* */steps/*/form */steps/*/id
    */steps/*/operation/name */steps/*/operation/output */steps/*/points/{keys}
    */steps/*/reject/reason_list */steps/*/reject/to */steps/*/repeat/until */steps/*/requires/*
    */steps/*/submit_roles/* */submit_roles/* */transitions/*/from */transitions/*/roles/*
    */transitions/*/to inspection_plans/*/id inspection_plans/*/steps/*/points/{keys}
    inspection_plans/*/steps/{keys} inspection_plans/*/when inspection_plans/*/workflow {keys}
  `,
}
