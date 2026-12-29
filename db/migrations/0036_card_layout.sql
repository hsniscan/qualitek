-- How the card of a record type is arranged for everybody (decision 0032, "7c'nin tarifi", Adım A2): its
-- tabs, the boxes in them, the fields in those and the hidden ones, in record_types.<type>.card_layout of
-- the definition. The sixth difference two versions may have, beside a column that is added (0031, 0035),
-- the name of one (0032), a column that goes into the archive or comes back (0033), and how a table is
-- arranged (0034). No table is changed and none is locked: the server of before works with these functions
-- as it did.
--
-- What must hold even if the server is wrong: nothing but that one part of one type is another one. Its
-- fields, its archive, the card of every other type, the tables, the records and the roles stay letter by
-- letter. An arrangement takes nothing from anybody and gives nothing: whoever may see a field that is
-- hidden on the card sees it in the tables. So whether a name in it is one of the type, and whether every
-- name the person could not see kept its place, is asked by the server alone.
--
-- What is absent, null or of another kind than it should be must never let a change through: whatever is
-- not true is refused. The functions follow the rules at the top of 0008. No package, table or role is
-- named here (rule 1).

-- 1. Whether a tab or a box may be called so: a text in every language of the project, and otherwise only
-- texts under a code of a language. Wider than app_table_label_fits (0032), which is for a name somebody
-- wrote here: on a card stand the names a package gave too, of any length and in every language the
-- package has. Never null: what is not there does not fit. Closed to the application.
create function app_card_label_fits(p_label pg_catalog.jsonb, p_languages pg_catalog.jsonb)
returns pg_catalog.bool
language plpgsql immutable
set search_path = ''
as $fn$
begin
  if pg_catalog.jsonb_typeof(p_label) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_languages) is distinct from 'array' then
    return false;
  end if;
  return p_label <> '{}'::pg_catalog.jsonb
     and p_label ?& array(select l.id from pg_catalog.jsonb_array_elements_text(p_languages) as l(id))
     and not exists (select 1 from pg_catalog.jsonb_each(p_label) as l(language, name)
                      where l.language !~ '^[a-z]{2}$'
                         or pg_catalog.jsonb_typeof(l.name) <> 'string'
                         or l.name = '""'::pg_catalog.jsonb);
end
$fn$;

revoke all on function app_card_label_fits(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 2. The one record type whose card is arranged otherwise in the second definition, or no row when the two
-- differ by anything else. The arrangement that is new is there: only taking a change back brings a card
-- without any, and that is asked the other way round. It has the form the schema gives it (card_layout):
--   tabs      'general' first and only there; no id of a tab or a box twice on the whole card
--   general   'rest' and 'custom' are in it: what is named nowhere stands there, so nothing is lost
--   custom    never off: a column that is added has to be seen
--   label     none of general, rest and custom, the page says those
-- At most 120 tabs, 400 boxes and 1600 names, the hidden ones too: wider than the schema, so that a larger
-- card there needs no migration. Closed to the application.
create function app_card_arranged(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (type pg_catalog.text)
language plpgsql immutable
set search_path = ''
as $fn$
declare
  -- Taken out of the documents once: every look into one of them unpacks all of it.
  v_types_before pg_catalog.jsonb := p_before -> 'record_types';
  v_types pg_catalog.jsonb := p_after -> 'record_types';
  v_languages pg_catalog.jsonb := p_after #> '{project,languages}';
  v_found pg_catalog.int8;
  v_type pg_catalog.text;
  v_was pg_catalog.jsonb;
  v_now pg_catalog.jsonb;
  v_layout pg_catalog.jsonb;
  v_tab pg_catalog.jsonb;
  v_at pg_catalog.int8;
  v_box pg_catalog.jsonb;
  v_id pg_catalog.text;
  -- Of the tabs and the boxes: no id can be one of both.
  v_ids pg_catalog.text[] := '{}';
  v_boxes pg_catalog.int4 := 0;
  -- The names of every box, and the hidden ones.
  v_lists pg_catalog.jsonb[];
  v_list pg_catalog.jsonb;
  v_names pg_catalog.int4 := 0;
begin
  if pg_catalog.jsonb_typeof(p_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_after) is distinct from 'object' then
    return;
  end if;
  if p_before - 'record_types' <> p_after - 'record_types'
     or pg_catalog.jsonb_typeof(v_types_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_types) is distinct from 'object' then
    return;
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(v_types) as t(id)
              where not v_types_before ? t.id) then
    return;
  end if;
  select pg_catalog.count(*), pg_catalog.min(t.key)
    into v_found, v_type
    from pg_catalog.jsonb_each(v_types_before) as t(key, def)
   where t.def is distinct from v_types -> t.key;
  if v_found <> 1 then
    return;
  end if;

  v_was := v_types_before -> v_type;
  v_now := v_types -> v_type;
  if pg_catalog.jsonb_typeof(v_was) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_now) is distinct from 'object' then
    return;
  end if;
  v_layout := v_now -> 'card_layout';
  if v_was - 'card_layout' <> v_now - 'card_layout'
     or pg_catalog.jsonb_typeof(v_layout) is distinct from 'object' then
    return;
  end if;
  if v_layout - array['tabs', 'hidden'] <> '{}'
     or pg_catalog.jsonb_typeof(v_layout -> 'tabs') is distinct from 'array'
     or pg_catalog.jsonb_typeof(v_layout -> 'hidden') is distinct from 'array' then
    return;
  end if;
  if pg_catalog.jsonb_array_length(v_layout -> 'tabs') not between 1 and 120 then
    return;
  end if;

  v_lists := array[v_layout -> 'hidden'];
  for v_tab, v_at in
    select t.tab, t.n from pg_catalog.jsonb_array_elements(v_layout -> 'tabs') with ordinality as t(tab, n)
     order by t.n
  loop
    if pg_catalog.jsonb_typeof(v_tab) <> 'object' then
      return;
    end if;
    v_id := v_tab ->> 'id';
    if v_tab - array['id', 'label', 'boxes'] <> '{}'
       or pg_catalog.jsonb_typeof(v_tab -> 'id') is distinct from 'string'
       or v_id !~ '^(general|tab_[0-9a-f]{12})$'
       or (v_id = 'general') <> (v_at = 1)
       or v_tab ? 'label'
          and (v_id = 'general' or not public.app_card_label_fits(v_tab -> 'label', v_languages))
       or pg_catalog.jsonb_typeof(v_tab -> 'boxes') is distinct from 'array' then
      return;
    end if;
    v_ids := v_ids || v_id;
    v_boxes := v_boxes + pg_catalog.jsonb_array_length(v_tab -> 'boxes');
    if v_boxes > 400 then
      return;
    end if;
    for v_box in select b.box from pg_catalog.jsonb_array_elements(v_tab -> 'boxes') as b(box) loop
      if pg_catalog.jsonb_typeof(v_box) <> 'object' then
        return;
      end if;
      v_id := v_box ->> 'id';
      if v_box - array['id', 'label', 'off', 'fields'] <> '{}'
         or pg_catalog.jsonb_typeof(v_box -> 'id') is distinct from 'string'
         or v_id !~ '^(rest|custom|parents|box_[0-9a-f]{12})$'
         or v_id in ('rest', 'custom') and (v_at > 1 or v_box ? 'label')
         or v_box ? 'label' and not public.app_card_label_fits(v_box -> 'label', v_languages)
         or v_box ? 'off' and (v_id = 'custom' or v_box -> 'off' <> 'true')
         or pg_catalog.jsonb_typeof(v_box -> 'fields') is distinct from 'array' then
        return;
      end if;
      v_ids := v_ids || v_id;
      v_lists := v_lists || (v_box -> 'fields');
    end loop;
  end loop;
  if not v_ids @> array['rest', 'custom']
     or (select pg_catalog.count(distinct i.id) <> pg_catalog.count(*)
           from pg_catalog.unnest(v_ids) as i(id)) then
    return;
  end if;

  foreach v_list in array v_lists loop
    v_names := v_names + pg_catalog.jsonb_array_length(v_list);
    if v_names > 1600 then
      return;
    end if;
    if (select pg_catalog.count(distinct e.entry) <> pg_catalog.count(*)
          from pg_catalog.jsonb_array_elements(v_list) as e(entry))
       -- "column" of the schema: a path, a group, or one place of a link
       or exists (
            select 1 from pg_catalog.jsonb_array_elements(v_list) as e(entry)
             where pg_catalog.jsonb_typeof(e.entry) <> 'string'
                or e.entry #>> '{}' !~ ('^(group:[a-z][a-z0-9_]*(:[a-z][a-z0-9_]*)?'
                                        || '|(\{method\}|[a-z][a-z0-9_]*)(\[(0|[1-9][0-9]*)\])?'
                                        || '(\.[a-z][a-z0-9_]*(\[(0|[1-9][0-9]*)\])?)*)$')) then
      return;
    end if;
  end loop;
  type := v_type;
  return next;
end
$fn$;

revoke all on function app_card_arranged(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 3. app_definition_activate_table as it was written in 0034, for all six kinds of change. The person, the
-- lock, the conditions of the patch, those of what it takes back, and that the result of taking back is the
-- definition the current version was made from, are the same. 'activated', or, and then nothing is changed:
--   invalid_patch   anything 0034 lists under this name, where the step may now also be a card that is
--                   arranged otherwise
--   column_in_use   as in 0033: only when a column that was added is taken back. An arrangement holds
--                   nothing anybody wrote
create or replace function app_definition_activate_table(p_token_hash pg_catalog.bytea,
                                                         p_project_id pg_catalog.uuid,
                                                         p_patch_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_patch pg_catalog.record;
  -- The step that is asked about: the change itself, or the one that is taken back.
  v_from pg_catalog.jsonb;
  v_to pg_catalog.jsonb;
  v_changed pg_catalog.record;
  v_is_listed pg_catalog.bool;
  v_is_added pg_catalog.bool;
begin
  if p_patch_id is null then
    raise exception 'app: invalid argument p_patch_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_definition_editor_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    outcome := v_at.outcome;
    return next;
    return;
  end if;

  select dp.result_version_id, dp.status, b.document as before, v.document as after,
         origin.document as origin,
         (select pg_catalog.min(w.decided_at) from public.definition_patch as w
           where w.project_id = dp.project_id
             and w.result_version_id = dp.base_version_id) as added_at
    into v_patch
    from public.definition_patch as dp
    join public.definition_version as v on v.id = dp.result_version_id
                                       and v.project_id = dp.project_id
                                       and v.parent_id = dp.base_version_id
    join public.definition_version as b on b.id = dp.base_version_id
                                       and b.project_id = dp.project_id
    left join public.definition_version as origin on origin.id = b.parent_id
                                                 and origin.project_id = dp.project_id
    left join public.definition_patch as undone on undone.id = dp.reverts_patch_id
                                               and undone.project_id = dp.project_id
                                               and undone.status = 'applied'
                                               and undone.about_table
                                               and undone.base_version_id is not null
                                               and undone.result_version_id = dp.base_version_id
   where dp.id = p_patch_id
     and dp.project_id = p_project_id
     and dp.decided_by = v_at.user_id
     and dp.decided_at = pg_catalog.now()
     and dp.base_version_id = v_at.current_definition_id
     and dp.about_table
     and (dp.status = 'applied' and v.source = 'screen'
          or dp.status = 'reverted' and v.source = 'revert' and undone.id is not null);
  if not found or v_at.project_status <> 'active'
     or v_patch.status = 'reverted' and v_patch.after is distinct from v_patch.origin then
    outcome := 'invalid_patch';
    return next;
    return;
  end if;

  if v_patch.status = 'applied' then
    v_from := v_patch.before;
    v_to := v_patch.after;
  else
    v_from := v_patch.origin;
    v_to := v_patch.before;
  end if;
  select * into v_changed from public.app_table_added_field(v_from, v_to);
  v_is_listed := found;
  v_is_added := found;
  if not v_is_listed then
    select * into v_changed from public.app_table_renamed_field(v_from, v_to);
    v_is_listed := found;
  end if;
  if not v_is_listed then
    select * into v_changed from public.app_table_archived_field(v_from, v_to);
    v_is_listed := found;
  end if;
  if not v_is_listed then
    select * into v_changed from public.app_table_restored_field(v_from, v_to);
    v_is_listed := found;
  end if;
  if not v_is_listed then
    -- Of no field: v_changed keeps the columns it is asked for below.
    perform 1 from public.app_table_arranged(v_from, v_to);
    v_is_listed := found;
  end if;
  if not v_is_listed then
    perform 1 from public.app_card_arranged(v_from, v_to);
    v_is_listed := found;
  end if;
  outcome := case
    when not v_is_listed then 'invalid_patch'
    when v_is_added
         and v_from #> array['record_types', v_changed.type, 'archived_fields'] ? v_changed.field
      then 'invalid_patch'
    when v_patch.status = 'reverted' and v_is_added
         and public.app_column_is_written(
               p_project_id => p_project_id, p_type => v_changed.type, p_field => v_changed.field,
               p_since => v_patch.added_at) then 'column_in_use'
    else 'activated'
  end;
  if outcome = 'activated' then
    update public.project as p set current_definition_id = v_patch.result_version_id
     where p.id = p_project_id;
  end if;
  return next;
end
$fn$;
