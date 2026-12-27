-- Giving a column of a table another name, and taking that back (decision 0031, "6b-2'nin tarifi",
-- Adım 2). A second difference two versions may have beside the added column of 0031: the label of one
-- field, in the way every column is named, and nothing else. No table is changed and none is locked:
-- the server of before works with these functions as it did.
--
-- What may go in force is still listed, for the server may be wrong. What may be taken back is asked
-- more closely than in 0031, for a name can be taken back from a column somebody wrote into:
--   - the result is, letter by letter, the definition the current version was made from. That the two
--     differ by one of the listed things does not say so: a column of before could go with it, whatever
--     was written into it;
--   - and what is undone was one of the listed things itself. That the definition of before comes back
--     does not say so: only the row of a patch says that a change was one of a table, the application
--     writes that row, and it can write a second one about a version a change of roles has made. A right
--     that was taken from somebody would come back the way of the tables.
--
-- The functions follow the rules at the top of 0008. No package, table or role is named here (rule 1).

-- 1. Whether a column may be called so: a text of 1 to 60 letters in every language of the project and
-- in no other. The same is asked of the name of a new column, inside app_table_added_field (0031).
-- Never null: what is not there does not fit. Closed to the application.
create function app_table_label_fits(p_label pg_catalog.jsonb, p_languages pg_catalog.jsonb)
returns pg_catalog.bool
language plpgsql immutable
set search_path = ''
as $fn$
declare
  v_languages pg_catalog.text[];
begin
  if pg_catalog.jsonb_typeof(p_label) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_languages) is distinct from 'array' then
    return false;
  end if;
  v_languages := array(select l.id from pg_catalog.jsonb_array_elements_text(p_languages) as l(id));
  return p_label <> '{}'::pg_catalog.jsonb
     and p_label ?& v_languages
     and p_label - v_languages = '{}'::pg_catalog.jsonb
     and not exists (select 1 from pg_catalog.jsonb_each(p_label) as l(language, name)
                      where pg_catalog.jsonb_typeof(l.name) <> 'string'
                         or pg_catalog.char_length(l.name #>> '{}') not between 1 and 60);
end
$fn$;

revoke all on function app_table_label_fits(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 2. The one field that is called otherwise in the second definition, or no row when the two differ by
-- anything else. Only a field that stands in both by itself, in record_types.<type>.fields: not one of
-- a group, no place of a link, no role and no table. The new name is put into the first definition, and
-- that must be the second one. Closed to the application.
create function app_table_renamed_field(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (type pg_catalog.text, field pg_catalog.text)
language plpgsql immutable
set search_path = ''
as $fn$
declare
  -- Taken out of the documents once: every look into one of them unpacks all of it.
  v_types_before pg_catalog.jsonb := p_before -> 'record_types';
  v_types pg_catalog.jsonb := p_after -> 'record_types';
  v_found pg_catalog.int8;
  v_type pg_catalog.text;
  v_field pg_catalog.text;
  v_label pg_catalog.jsonb;
begin
  if pg_catalog.jsonb_typeof(v_types_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_types) is distinct from 'object' then
    return;
  end if;
  select pg_catalog.count(*), pg_catalog.min(t.key), pg_catalog.min(f.key)
    into v_found, v_type, v_field
    from pg_catalog.jsonb_each(v_types) as t(key, def)
   cross join lateral (select v_types_before #> array[t.key, 'fields'] as fields) as b
   cross join lateral pg_catalog.jsonb_each(
     case when pg_catalog.jsonb_typeof(t.def -> 'fields') = 'object' then t.def -> 'fields' end)
     as f(key, def)
   where b.fields ? f.key
     and f.def -> 'label' is distinct from b.fields #> array[f.key, 'label'];
  if v_found <> 1 then
    return;
  end if;
  v_label := v_types #> array[v_type, 'fields', v_field, 'label'];
  if not public.app_table_label_fits(v_label, p_after #> '{project,languages}')
     or pg_catalog.jsonb_set(
          p_before, array['record_types', v_type, 'fields', v_field, 'label'], v_label)
          is distinct from p_after then
    return;
  end if;
  type := v_type;
  field := v_field;
  return next;
end
$fn$;

revoke all on function app_table_renamed_field(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 3. app_definition_activate_table as it was written in 0031, for both kinds of change. The person, the
-- lock, the conditions of the patch and those of what it takes back are the same. 'activated', or, and
-- then nothing is changed:
--   invalid_patch   anything 0031 lists under this name; and now: the two definitions differ by
--                   neither an added column nor the name of one; or, when a change is taken back, the
--                   result is not the definition the current version was made from (its parent), or the
--                   step from that one to the current version is none of the two. That it was the
--                   current version that brought the column is part of this
--   column_in_use   a column that was added is taken back, and something was written into it since: the
--                   question of 0031, from the same moment. Not asked of a name: whatever was written
--                   stays where it is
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
  v_is_added := found;
  if not v_is_added then
    select * into v_changed from public.app_table_renamed_field(v_from, v_to);
  end if;
  outcome := case
    when not found then 'invalid_patch'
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
