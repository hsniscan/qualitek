-- The options of a list, changed from a column that shows them (decision 0031, "6b-4'ün tarifi", Parça B):
-- given another name, added at the end, closed and opened again, all of it in one change. The seventh
-- difference two versions may have, beside a column that is added (0031, 0035), the name of one (0032), a
-- column that goes into the archive or comes back (0033), how a table is arranged (0034) and how a card is
-- (0036). No table is changed and none is locked: the server of before works with these functions as it did.
--
-- What must hold even if the server is wrong: one list alone is another one, no option leaves it, moves in
-- it or becomes another option, and an option that is added has an id nobody can have written before. So
-- whatever stands in a record is still read, and nothing is written into any. Whether the project names an
-- option that is closed, and whether two names look the same, is asked by the server alone.
--
-- What is absent, null or of another kind than it should be must never let a change through: whatever is
-- not true is refused. The functions follow the rules at the top of 0008. No package, table or list is
-- named here (rule 1).

-- 1. The one list whose options are other ones in the second definition, with the ids of those that were
-- added, or no row when the two differ by anything else. Closed to the application. What may differ is
-- option_lists.<list>.items alone:
--   an option that was there   stands where it stood, under its id. Its name, one of a column (0032): its
--                              short name goes with it, a form would go on saying the old one. And whether it
--                              can be chosen
--   an option that is added    stands after all of them, with an id made by the server, a name and, where the
--                              others have a place in the list (order), the next one. 200 in all, those that
--                              are closed too; a list that has more already can still be changed otherwise
-- At least one can be chosen afterwards. Where a group or a table of some records has a part for each option
-- (repeat_over, rows.over), only the names may be other ones: there would be a column or a row more or less.
create function app_table_options_edited(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (list pg_catalog.text, added pg_catalog.text[])
language plpgsql immutable
set search_path = ''
as $fn$
declare
  -- Taken out of the documents once: every look into one of them unpacks all of it.
  v_lists_before pg_catalog.jsonb := p_before -> 'option_lists';
  v_lists pg_catalog.jsonb := p_after -> 'option_lists';
  v_types pg_catalog.jsonb := p_after -> 'record_types';
  v_languages pg_catalog.jsonb := p_after #> '{project,languages}';
  v_found pg_catalog.int8;
  v_list pg_catalog.text;
  v_was pg_catalog.jsonb;
  v_now pg_catalog.jsonb;
  v_standing pg_catalog.int4;
  v_added pg_catalog.text[];
  v_last pg_catalog.numeric;
  v_only_names pg_catalog.bool;
begin
  if pg_catalog.jsonb_typeof(p_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_after) is distinct from 'object' then
    return;
  end if;
  if p_before - 'option_lists' <> p_after - 'option_lists'
     or pg_catalog.jsonb_typeof(v_lists_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_lists) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_types) is distinct from 'object' then
    return;
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(v_lists) as l(id)
              where not v_lists_before ? l.id) then
    return;
  end if;
  select pg_catalog.count(*), pg_catalog.min(l.key)
    into v_found, v_list
    from pg_catalog.jsonb_each(v_lists_before) as l(key, def)
   where l.def is distinct from v_lists -> l.key;
  if v_found <> 1 then
    return;
  end if;

  v_was := v_lists_before -> v_list;
  v_now := v_lists -> v_list;
  if pg_catalog.jsonb_typeof(v_was) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_now) is distinct from 'object' then
    return;
  end if;
  if v_was - 'items' <> v_now - 'items'
     or pg_catalog.jsonb_typeof(v_was -> 'items') is distinct from 'array'
     or pg_catalog.jsonb_typeof(v_now -> 'items') is distinct from 'array' then
    return;
  end if;
  v_was := v_was -> 'items';
  v_now := v_now -> 'items';
  v_standing := pg_catalog.jsonb_array_length(v_was);
  if exists (select 1 from pg_catalog.jsonb_array_elements(v_was || v_now) as i(item)
              where pg_catalog.jsonb_typeof(i.item) <> 'object') then
    return;
  end if;

  select exists (
           select 1 from pg_catalog.jsonb_each(v_types) as t(key, def)
            cross join lateral pg_catalog.jsonb_each(
              case when pg_catalog.jsonb_typeof(t.def -> 'field_groups') = 'object'
                   then t.def -> 'field_groups' end) as g(key, def)
            where g.def ->> 'repeat_over' = v_list)
      or exists (
           select 1 from pg_catalog.jsonb_each(v_types) as t(key, def)
            cross join lateral pg_catalog.jsonb_each(
              case when pg_catalog.jsonb_typeof(t.def -> 'fields') = 'object'
                   then t.def -> 'fields' end) as f(key, def)
            where f.def #>> '{rows,over}' = v_list)
    into v_only_names;

  -- Those that were there. One that is gone, or that stands elsewhere, has another id in its place.
  if exists (
       select 1 from pg_catalog.jsonb_array_elements(v_was) with ordinality as b(item, n)
         left join pg_catalog.jsonb_array_elements(v_now) with ordinality as a(item, n) on a.n = b.n
        where (a.item - array['label', 'short', 'active']
                 = b.item - array['label', 'short', 'active']) is not true
           or case when a.item -> 'label' is distinct from b.item -> 'label'
                   then a.item ? 'short'
                        or not public.app_table_label_fits(a.item -> 'label', v_languages)
                   else a.item -> 'short' is distinct from b.item -> 'short' end
           or a.item ? 'active' and pg_catalog.jsonb_typeof(a.item -> 'active') <> 'boolean'
           or v_only_names and a.item -> 'active' is distinct from b.item -> 'active') then
    return;
  end if;
  if not exists (select 1 from pg_catalog.jsonb_array_elements(v_now) as a(item)
                  where a.item -> 'active' is distinct from 'false'::pg_catalog.jsonb) then
    return;
  end if;

  -- Those that are added.
  select coalesce(pg_catalog.array_agg(a.item ->> 'id' order by a.n), '{}')
    into v_added
    from pg_catalog.jsonb_array_elements(v_now) with ordinality as a(item, n)
   where a.n > v_standing;
  if pg_catalog.cardinality(v_added) > 0 then
    select pg_catalog.max((b.item ->> 'order')::pg_catalog.numeric)
      into v_last
      from pg_catalog.jsonb_array_elements(v_was) as b(item)
     where pg_catalog.jsonb_typeof(b.item -> 'order') = 'number';
    if v_only_names
       or pg_catalog.jsonb_array_length(v_now) > 200
       or (select pg_catalog.count(distinct i.id) <> pg_catalog.count(*)
             from pg_catalog.unnest(v_added) as i(id))
       or exists (select 1 from pg_catalog.jsonb_array_elements(v_was) as b(item)
                   where b.item ->> 'id' = any (v_added))
       or exists (
            select 1 from pg_catalog.jsonb_array_elements(v_now) with ordinality as a(item, n)
             where a.n > v_standing
               and (a.item - array['id', 'label', 'order'] <> '{}'
                    or pg_catalog.jsonb_typeof(a.item -> 'id') is distinct from 'string'
                    or a.item ->> 'id' !~ '^option_[0-9a-f]{12}$'
                    or not public.app_table_label_fits(a.item -> 'label', v_languages)
                    or a.item -> 'order'
                         is distinct from pg_catalog.to_jsonb(v_last + (a.n - v_standing)))) then
      return;
    end if;
  end if;
  list := v_list;
  added := v_added;
  return next;
end
$fn$;

revoke all on function app_table_options_edited(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 2. Whether one of these options was ever written into a record of the project since that moment, though it
-- is no longer there or the record lies in the bin: as app_column_is_written (0031), with its minute and by
-- the same two indexes, of every type of the definition in force. The history keeps one value of one field
-- in each row, a text or a list of them, also of a field beside a link and of one in a row of a table: so no
-- text is searched. It is exact for ids that are made at random, and is asked of no others. Not SECURITY
-- DEFINER: it is asked in the scope of a project, and sees nothing else.
create function app_option_is_written(p_project_id pg_catalog.uuid, p_options pg_catalog.text[],
                                      p_since pg_catalog.timestamptz)
returns pg_catalog.bool
language plpgsql stable security invoker
set search_path = ''
as $fn$
begin
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_options is null then
    raise exception 'app: invalid argument p_options' using errcode = 'QK010';
  end if;
  if p_since is null then
    raise exception 'app: invalid argument p_since' using errcode = 'QK010';
  end if;
  return exists (
    select 1 from public.record_change as c
     where c.record_id = any (array(
             select r.id from public.record as r
              where r.project_id = p_project_id
                and r.type = any (array(
                      select t.id
                        from public.project as p
                        join public.definition_version as v on v.id = p.current_definition_id
                                                           and v.project_id = p.id
                       cross join lateral pg_catalog.jsonb_object_keys(v.document -> 'record_types') as t(id)
                       where p.id = p_project_id))
                and r.updated_at >= p_since - '1 minute'::pg_catalog.interval))
       and c.project_id = p_project_id
       and c.new_value ?| p_options);
end
$fn$;

revoke all on function app_option_is_written(pg_catalog.uuid, pg_catalog.text[],
  pg_catalog.timestamptz) from public;
grant execute on function app_option_is_written(pg_catalog.uuid, pg_catalog.text[],
  pg_catalog.timestamptz) to qualitek_app_access;

-- 3. app_definition_activate_table as it was written in 0036, for all seven kinds of change. The person, the
-- lock, the conditions of the patch, those of what it takes back, and that the result of taking back is the
-- definition the current version was made from, are the same. 'activated', or, and then nothing is changed:
--   invalid_patch   anything 0036 lists under this name, where the step may now also be the options of a list
--   column_in_use   as in 0036
--   option_in_use   only when options that were added are taken back: one of them was written into a record,
--                   which would name an option that is not there. Names, closing and opening go back whatever
--                   was written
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
  -- The ids of the options that are added; none for every other change.
  v_options pg_catalog.text[] := '{}';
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
  if not v_is_listed then
    select e.added into v_options from public.app_table_options_edited(v_from, v_to) as e;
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
    when v_patch.status = 'reverted' and pg_catalog.cardinality(v_options) > 0
         and public.app_option_is_written(
               p_project_id => p_project_id, p_options => v_options,
               p_since => v_patch.added_at) then 'option_in_use'
    else 'activated'
  end;
  if outcome = 'activated' then
    update public.project as p set current_definition_id = v_patch.result_version_id
     where p.id = p_project_id;
  end if;
  return next;
end
$fn$;
