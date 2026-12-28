-- Three more kinds of column (options, a person, a party), a list of options that is written for one
-- column, and a column that is open to a role outside the house from the start (decision 0031, "6b-3'ün
-- tarifi", Adım 2). Only app_table_added_field (0031) is written anew: what one change may add is still
-- listed there, and nothing else asks it otherwise than before. No table is changed and none is locked:
-- the server of before works with this function as it did.
--
-- What must hold even if the server is wrong:
--   - a list of the project does not change with a column, and one that is written for a column is a
--     whole new one, of the module of its records, and is the list of that column;
--   - a role outside the house either does not see the column, by name, or sees it by all its lists say
--     and, unless it may write these records, is kept from writing it by name: whoever lets the role
--     change the records later does not open the column with that;
--   - no role loses or gets anything else.
-- Not asked: which role the person meant to open and whether they may. A server that is wrong opens, at
-- the most, an empty column to a role nobody has chosen. Nor whether two options look the same.
--
-- What is absent, null or of another kind than it should be must never let a change through: whatever is
-- not true is refused. The functions follow the rules at the top of 0008. No package, table or role is
-- named here (rule 1).

-- The one field the second definition has more than the first, or no row when the two differ by
-- anything else. Closed to the application. What may differ:
--   record_types.<type>.fields      the field: added in the project ("custom"), of one of the types
--                                   somebody may add, with nothing but a name (app_table_label_fits) and
--                                   what its type needs (libs/engine/src/tables/column.ts). No
--                                   editable_by, no formula, no default, not several values, and of a
--                                   person not which roles
--   option_lists                    of a field with options that points to it: one list more, "custom",
--                                   with 2 to 30 options, each an id and a name. Otherwise the field
--                                   points to a list that was there and is of no other column
--   views.<one table of the type>   the field, once, in columns, and at most once in filters
--   roles.<any>.hidden_fields       the field, under its own type
--   roles.<outside>.readonly_fields the same
--   roles.<any>.visible_fields      the same, only in a list that was there
-- The field is taken out of those places and what is left must be the first definition. A list of
-- hidden_fields, readonly_fields or filters that is empty then and was not there before says the same as
-- none. Not so one of visible_fields: an empty one shows nothing, none shows everything.
--
-- A role that is not surely of the main contractor and of the whole project (isOutsideRole in
-- libs/engine/src/tables) has one of three (libs/engine/src/tables/open.ts):
--   nothing         hidden by name and in no other list: also a role that does not read the type, and one
--                   whose visible_fields leave the field out, because that list may be taken away later
--   seeing it       in readonly_fields, not hidden, and it does see it (app_role_sees_field, 0033)
--   writing it too  in neither, it sees it, and it opens or changes records of the type
-- A role of the house is not kept from writing the field: that would be a right of the first day only.
create or replace function app_table_added_field(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (type pg_catalog.text, field pg_catalog.text)
language plpgsql immutable
set search_path = ''
as $fn$
declare
  c_parts constant pg_catalog.text[] := array['record_types', 'option_lists', 'views', 'roles'];
  -- Taken out of the documents once: every look into one of them unpacks all of it.
  v_types_before pg_catalog.jsonb := p_before -> 'record_types';
  v_types pg_catalog.jsonb := p_after -> 'record_types';
  v_options_before pg_catalog.jsonb := p_before -> 'option_lists';
  v_options pg_catalog.jsonb := p_after -> 'option_lists';
  v_views_before pg_catalog.jsonb := p_before -> 'views';
  v_views pg_catalog.jsonb := p_after -> 'views';
  v_roles_before pg_catalog.jsonb := p_before -> 'roles';
  v_roles pg_catalog.jsonb := p_after -> 'roles';
  v_languages pg_catalog.jsonb := p_after #> '{project,languages}';
  v_found pg_catalog.int8;
  v_type pg_catalog.text;
  v_field pg_catalog.text;
  v_name pg_catalog.jsonb;
  v_def pg_catalog.jsonb;
  v_kind pg_catalog.text;
  v_id pg_catalog.text;
  v_view pg_catalog.jsonb;
  v_role pg_catalog.jsonb;
  v_was pg_catalog.jsonb;
  v_list pg_catalog.jsonb;
  v_part pg_catalog.text;
  v_hidden pg_catalog.bool;
  v_readonly pg_catalog.bool;
  v_listed pg_catalog.bool;
  v_left pg_catalog.jsonb := '{}';
begin
  if (p_after - c_parts) is distinct from (p_before - c_parts)
     or pg_catalog.jsonb_typeof(v_types) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_views) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_roles) is distinct from 'object' then
    return;
  end if;

  -- The field.
  select pg_catalog.count(*), pg_catalog.min(t.key), pg_catalog.min(f.key)
    into v_found, v_type, v_field
    from pg_catalog.jsonb_each(v_types) as t(key, def)
   cross join lateral pg_catalog.jsonb_each(
     case when pg_catalog.jsonb_typeof(t.def -> 'fields') = 'object' then t.def -> 'fields' end)
     as f(key, def)
   where (v_types_before #> array[t.key, 'fields'] ? f.key) is not true;
  if v_found <> 1 then
    return;
  end if;
  v_def := v_types #> array[v_type, 'fields', v_field];
  if v_field !~ '^field_[0-9a-f]{12}$'
     or pg_catalog.jsonb_typeof(v_def) is distinct from 'object'
     or (v_types #- array[v_type, 'fields', v_field]) is distinct from v_types_before then
    return;
  end if;
  v_kind := v_def ->> 'type';
  if v_def -> 'custom' is distinct from 'true'::pg_catalog.jsonb
     or (v_kind in ('text', 'number', 'date', 'boolean', 'choice', 'user', 'party')) is not true
     or not public.app_table_label_fits(v_def -> 'label', v_languages)
     or exists (select 1 from pg_catalog.jsonb_each(v_def) as k(key, value)
                 where not case k.key
                   when 'type' then true
                   when 'label' then true
                   when 'custom' then true
                   when 'unit' then v_kind = 'number'
                     and k.value in ('"mm"', '"in"', '"m"', '"kg"', '"°C"', '"bar"', '"%"')
                   when 'decimals' then v_kind = 'number' and k.value in ('0', '1', '2', '3')
                   when 'happened' then v_kind = 'date' and k.value = 'true'
                   when 'options' then v_kind = 'choice'
                     and pg_catalog.jsonb_typeof(k.value) = 'string'
                   else false
                 end)
     or (v_kind = 'choice' and not v_def ? 'options') then
    return;
  end if;

  -- Its options.
  v_id := v_def ->> 'options';
  if v_options is distinct from v_options_before then
    -- A list more: with it taken out what is left are the lists of before, so it was none of them.
    if v_id is null
       or pg_catalog.jsonb_typeof(v_options) is distinct from 'object'
       or v_id !~ '^list_[0-9a-f]{12}$'
       or (v_options - v_id) is distinct from coalesce(v_options_before, '{}') then
      return;
    end if;
    v_list := v_options -> v_id;
    if pg_catalog.jsonb_typeof(v_list) is distinct from 'object' then
      return;
    end if;
    if (v_list - array['label', 'module', 'custom', 'items']) <> '{}'
       or v_list -> 'custom' is distinct from 'true'::pg_catalog.jsonb
       or pg_catalog.jsonb_typeof(v_list -> 'module') is distinct from 'string'
       or v_list -> 'module' is distinct from v_types #> array[v_type, 'module']
       or not public.app_table_label_fits(v_list -> 'label', v_languages)
       or pg_catalog.jsonb_typeof(v_list -> 'items') is distinct from 'array' then
      return;
    end if;
    v_list := v_list -> 'items';
    if pg_catalog.jsonb_array_length(v_list) not between 2 and 30
       or exists (select 1 from pg_catalog.jsonb_array_elements(v_list) as i(item)
                   where case
                           when pg_catalog.jsonb_typeof(i.item) = 'object'
                             then (i.item - array['id', 'label']) <> '{}'
                                  or pg_catalog.jsonb_typeof(i.item -> 'id') is distinct from 'string'
                                  or i.item ->> 'id' !~ '^option_[1-9][0-9]?$'
                                  or not public.app_table_label_fits(i.item -> 'label', v_languages)
                           else true
                         end) then
      return;
    end if;
    if (select pg_catalog.count(distinct i.item ->> 'id')
          from pg_catalog.jsonb_array_elements(v_list) as i(item))
         <> pg_catalog.jsonb_array_length(v_list) then
      return;
    end if;
  elsif v_kind = 'choice'
        and (pg_catalog.jsonb_typeof(v_options) is distinct from 'object'
             or pg_catalog.jsonb_typeof(v_options -> v_id) is distinct from 'object'
             or v_options -> v_id ? 'custom') then
    return;
  end if;

  -- The table.
  select pg_catalog.count(*), pg_catalog.min(v.key) into v_found, v_id
    from pg_catalog.jsonb_each(v_views) as v(key, def)
   where v.def -> 'columns' ? v_field;
  if v_found <> 1 then
    return;
  end if;
  v_view := v_views -> v_id;
  if v_view -> 'type' is distinct from '"grid"'::pg_catalog.jsonb
     or v_view ->> 'record_type' is distinct from v_type then
    return;
  end if;
  v_list := (v_view -> 'columns') - v_field;
  if pg_catalog.jsonb_array_length(v_list)
       <> pg_catalog.jsonb_array_length(v_view -> 'columns') - 1 then
    return;
  end if;
  v_view := pg_catalog.jsonb_set(v_view, array['columns'], v_list);
  if v_view -> 'filters' ? v_field then
    v_list := (v_view -> 'filters') - v_field;
    if pg_catalog.jsonb_array_length(v_list)
         <> pg_catalog.jsonb_array_length(v_view -> 'filters') - 1 then
      return;
    end if;
    v_view := case
      when v_list = '[]'::pg_catalog.jsonb and not v_views_before -> v_id ? 'filters'
        then v_view - 'filters'
      else pg_catalog.jsonb_set(v_view, array['filters'], v_list)
    end;
  end if;
  if pg_catalog.jsonb_set(v_views, array[v_id], v_view) is distinct from v_views_before then
    return;
  end if;

  -- The roles.
  v_name := pg_catalog.jsonb_build_array(v_field);
  for v_id, v_role in select r.key, r.role from pg_catalog.jsonb_each(v_roles) as r(key, role) loop
    v_hidden := (v_role #> array['hidden_fields', v_type] @> v_name) is true;
    v_readonly := (v_role #> array['readonly_fields', v_type] @> v_name) is true;
    v_listed := (v_role #> array['visible_fields', v_type] @> v_name) is true;
    if (v_role ->> 'party_scope' = 'all' and v_role ->> 'party_kind' = 'main_contractor') is true then
      if v_readonly then
        return;
      end if;
    elsif v_hidden then
      if v_readonly or v_listed then
        return;
      end if;
    elsif not public.app_role_sees_field(p_after, v_role, v_type, v_field)
          or (v_readonly
              or v_role #> array['records', v_type] @> '["create"]'
              or v_role #> array['records', v_type] @> '["update"]') is not true then
      return;
    end if;

    v_was := v_roles_before -> v_id;
    foreach v_part in array array['hidden_fields', 'readonly_fields'] loop
      continue when not case v_part when 'hidden_fields' then v_hidden else v_readonly end;
      v_list := (v_role #> array[v_part, v_type]) - v_field;
      v_role := case
        when v_list <> '[]'::pg_catalog.jsonb or v_was #> array[v_part, v_type] is not null
          then pg_catalog.jsonb_set(v_role, array[v_part, v_type], v_list)
        when (v_role -> v_part) - v_type <> '{}'::pg_catalog.jsonb or v_was -> v_part is not null
          then v_role #- array[v_part, v_type]
        else v_role - v_part
      end;
    end loop;
    if v_listed then
      v_role := pg_catalog.jsonb_set(v_role, array['visible_fields', v_type],
                                     (v_role #> array['visible_fields', v_type]) - v_field);
    end if;
    v_left := v_left || pg_catalog.jsonb_build_object(v_id, v_role);
  end loop;
  if v_left is distinct from v_roles_before then
    return;
  end if;

  type := v_type;
  field := v_field;
  return next;
end
$fn$;
