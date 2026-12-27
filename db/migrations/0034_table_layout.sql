-- How a table is arranged for everybody (decision 0031, "6b-6'nın tarifi", Adım 2): the order of its
-- columns and which of them start hidden, in views.<table>.layout of the definition. The fifth difference
-- two versions may have, beside a column that is added (0031), the name of one (0032), and a column that
-- goes into the archive or comes back (0033). No table is changed and none is locked: the server of before
-- works with these functions as it did.
--
-- What must hold even if the server is wrong: nothing but that one part of one table is another one. The
-- list the table is written with, its filters, every other view, the records and the roles stay letter by
-- letter. An arrangement takes nothing from anybody and gives nothing: whoever may see a column that starts
-- hidden opens it on their own screen. So whether a name in it is a column of the table, one that has to be
-- filled in a new row, or one that stays at the left, is asked by the server alone; the worst a wrong one
-- does is that such a column starts hidden until the change is taken back.
--
-- What is absent, null or of another kind than it should be must never let a change through: whatever is
-- not true is refused. The functions follow the rules at the top of 0008. No package, table or role is
-- named here (rule 1).

-- 1. The one table that is arranged otherwise in the second definition, or no row when the two differ by
-- anything else. The arrangement that is new is there (a table that is put back as it was made has one too,
-- with two empty lists: without it what people arranged on their own screens before would count again), it
-- has the form the schema gives it (view_layout), and it has another id than the one of before: by the id
-- a person's own arrangement knows upon which one it was made. Closed to the application.
create function app_table_arranged(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (view pg_catalog.text)
language plpgsql immutable
set search_path = ''
as $fn$
declare
  c_parts constant pg_catalog.text[] := array['id', 'order', 'hidden'];
  -- Taken out of the documents once: every look into one of them unpacks all of it.
  v_views_before pg_catalog.jsonb := p_before -> 'views';
  v_views pg_catalog.jsonb := p_after -> 'views';
  v_found pg_catalog.int8;
  v_view pg_catalog.text;
  v_was pg_catalog.jsonb;
  v_now pg_catalog.jsonb;
  v_layout pg_catalog.jsonb;
  v_list pg_catalog.jsonb;
begin
  if pg_catalog.jsonb_typeof(p_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_after) is distinct from 'object' then
    return;
  end if;
  if p_before - 'views' <> p_after - 'views'
     or pg_catalog.jsonb_typeof(v_views_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_views) is distinct from 'object' then
    return;
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(v_views) as v(id)
              where not v_views_before ? v.id) then
    return;
  end if;
  select pg_catalog.count(*), pg_catalog.min(v.key)
    into v_found, v_view
    from pg_catalog.jsonb_each(v_views_before) as v(key, def)
   where v.def is distinct from v_views -> v.key;
  if v_found <> 1 then
    return;
  end if;

  v_was := v_views_before -> v_view;
  v_now := v_views -> v_view;
  if pg_catalog.jsonb_typeof(v_was) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_now) is distinct from 'object' then
    return;
  end if;
  v_layout := v_now -> 'layout';
  if v_was ->> 'type' is distinct from 'grid'
     or v_was - 'layout' <> v_now - 'layout'
     or pg_catalog.jsonb_typeof(v_layout) is distinct from 'object' then
    return;
  end if;
  if not v_layout ?& c_parts
     or v_layout - c_parts <> '{}'
     or pg_catalog.jsonb_typeof(v_layout -> 'id') is distinct from 'string'
     or v_layout ->> 'id' !~ '^[0-9a-f]{12}$'
     or v_was #>> '{layout,id}' is not distinct from v_layout ->> 'id' then
    return;
  end if;
  foreach v_list in array array[v_layout -> 'order', v_layout -> 'hidden'] loop
    if pg_catalog.jsonb_typeof(v_list) is distinct from 'array' then
      return;
    end if;
    if pg_catalog.jsonb_array_length(v_list) > 400
       or (select pg_catalog.count(distinct e.entry) <> pg_catalog.count(*)
             from pg_catalog.jsonb_array_elements(v_list) as e(entry))
       or exists (
            select 1 from pg_catalog.jsonb_array_elements(v_list) as e(entry)
             where pg_catalog.jsonb_typeof(e.entry) <> 'string'
                or e.entry #>> '{}' !~ ('^[a-z][a-z0-9_]*(\[(0|[1-9][0-9]*)\])?'
                                        || '(\.[a-z][a-z0-9_]*(\[(0|[1-9][0-9]*)\])?)*$')) then
      return;
    end if;
  end loop;
  view := v_view;
  return next;
end
$fn$;

revoke all on function app_table_arranged(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 2. app_definition_activate_table as it was written in 0033, for all five kinds of change. The person, the
-- lock, the conditions of the patch, those of what it takes back, and that the result of taking back is the
-- definition the current version was made from, are the same. 'activated', or, and then nothing is changed:
--   invalid_patch   anything 0033 lists under this name, where the step may now also be a table that is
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
