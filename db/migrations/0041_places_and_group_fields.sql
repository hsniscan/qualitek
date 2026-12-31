-- The places of a link, and a field that is added to a group (decision 0031, "6b-5'in tarifi", Parça B): the
-- places get other names, new ones come after the last, and the last one goes when nothing was ever written
-- into it, all of it in one change. The eighth difference two versions may have, beside a column that is added
-- (0031, 0035), the name of one (0032), a column that goes into the archive or comes back (0033), how a table
-- is arranged (0034), how a card is (0036) and the options of a list (0040). A field in a group is no other
-- difference: app_table_added_field knows it from now on. No table is changed and none is locked: the server
-- of before works with these functions as it did.
--
-- What must hold even if the server is wrong: a record knows a place by its number, so no number is ever given
-- to another place once something stood there, no place in between goes, and no list of the project names a
-- place that is not there. What the database cannot tell: names that are moved along the list look like places
-- that are called otherwise. The server alone keeps it from happening ("6b-5'in bilinen sınırları"). Nor does it
-- ask whether two names look the same, what else keeps the last place, and whether a group is open to more
-- fields but for one thing: that the program works none of it out.
--
-- What is absent, null or of another kind than it should be must never let a change through: whatever is
-- not true is refused. The functions follow the rules at the top of 0008. No package, table, field or role is
-- named here (rule 1).

-- 1. app_role_sees_field as it was written in 0033, also for a field in a group, written <group>.<field>: a list
-- that names the group speaks of all its fields. Of a field that is in none it answers as it did.
create or replace function app_role_sees_field(p_definition pg_catalog.jsonb, p_role pg_catalog.jsonb,
                                               p_type pg_catalog.text, p_field pg_catalog.text)
returns pg_catalog.bool
language sql immutable
set search_path = ''
as $fn$
  select coalesce(
    pg_catalog.jsonb_typeof(m.module) = 'string'
    and pg_catalog.jsonb_typeof(p_definition -> 'modules') = 'object'
    and p_definition -> 'modules' ? (m.module #>> '{}')
    and p_role -> 'modules' @> pg_catalog.jsonb_build_array(m.module)
    and p_role #> array['records', p_type] @> '["read"]'
    and (p_role #> array['hidden_fields', p_type] @> m.field
         or p_role #> array['hidden_fields', p_type] @> m.whole) is not true
    and case
          when pg_catalog.jsonb_typeof(p_role -> 'visible_fields') = 'object'
               and p_role -> 'visible_fields' ? p_type
            then p_role #> array['visible_fields', p_type] @> m.field
                 or p_role #> array['visible_fields', p_type] @> m.whole
          else true
        end, false)
    from (select p_definition #> array['record_types', p_type, 'module'] as module,
                 pg_catalog.jsonb_build_array(p_field) as field,
                 -- Of a field in no group: the field itself.
                 pg_catalog.jsonb_build_array(pg_catalog.split_part(p_field, '.', 1)) as whole) as m
$fn$;

-- 2. The one field the second definition has more than the first, as it was written in 0035, or one more in a
-- group of a type (record_types.<type>.field_groups.<group>.fields). `field` is then <group>.<field>, as the
-- history (record_change.path) and the lists of the roles write it. Beside what 0035 lists, for one in a group:
--   the field               its place behind those that were added before (order), one more than the largest
--   the group               nothing in it is worked out by the program
--   views                   columns stay as they are: every table that shows the group has the field. The filters
--                           of one table may name it, <item>.<field>, each item of the group once
--   roles                   the lists name <group>.<field>; one that names the group speaks of the field too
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
  -- The group it is in; null: it is a field of the record itself.
  v_group pg_catalog.text;
  -- Where it stands in record_types.
  v_at pg_catalog.text[];
  -- As the lists of the roles write it: the field, or <group>.<field>.
  v_path pg_catalog.text;
  -- As a table writes it for one item: <item>.<field>. Null for a field that is in no group.
  v_items pg_catalog.text[];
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
  select pg_catalog.count(*), pg_catalog.min(n.type_id), pg_catalog.min(n.group_id), pg_catalog.min(n.field_id)
    into v_found, v_type, v_group, v_field
    from (
      select t.key as type_id, null::pg_catalog.text as group_id, f.key as field_id
        from pg_catalog.jsonb_each(v_types) as t(key, def)
       cross join lateral pg_catalog.jsonb_each(
         case when pg_catalog.jsonb_typeof(t.def -> 'fields') = 'object' then t.def -> 'fields' end)
         as f(key, def)
       where (v_types_before #> array[t.key, 'fields'] ? f.key) is not true
      union all
      select t.key, g.key, f.key
        from pg_catalog.jsonb_each(v_types) as t(key, def)
       cross join lateral pg_catalog.jsonb_each(
         case when pg_catalog.jsonb_typeof(t.def -> 'field_groups') = 'object'
              then t.def -> 'field_groups' end) as g(key, def)
       cross join lateral pg_catalog.jsonb_each(
         case when pg_catalog.jsonb_typeof(g.def -> 'fields') = 'object' then g.def -> 'fields' end)
         as f(key, def)
       where (v_types_before #> array[t.key, 'field_groups', g.key, 'fields'] ? f.key) is not true)
      as n;
  if v_found <> 1 then
    return;
  end if;
  v_at := case when v_group is null then array[v_type, 'fields', v_field]
               else array[v_type, 'field_groups', v_group, 'fields', v_field] end;
  v_path := case when v_group is null then v_field else v_group || '.' || v_field end;
  v_def := v_types #> v_at;
  if v_field !~ '^field_[0-9a-f]{12}$'
     or pg_catalog.jsonb_typeof(v_def) is distinct from 'object'
     or (v_types #- v_at) is distinct from v_types_before then
    return;
  end if;
  if v_group is not null then
    v_was := v_types_before #> array[v_type, 'field_groups', v_group];
    -- What the program works out in every item is filled in by it alone.
    if exists (select 1 from pg_catalog.jsonb_each(v_was -> 'fields') as f(key, def)
                where f.def ->> 'type' in ('computed', 'rollup', 'sequence'))
       or v_def -> 'order' is distinct from pg_catalog.to_jsonb(
            (select coalesce(pg_catalog.max((f.def ->> 'order')::pg_catalog.numeric), 0) + 1
               from pg_catalog.jsonb_each(v_was -> 'fields') as f(key, def)
              where pg_catalog.jsonb_typeof(f.def -> 'order') = 'number')) then
      return;
    end if;
    v_list := v_options_before #> array[v_was ->> 'repeat_over', 'items'];
    v_items := array(
      select (i.item ->> 'id') || '.' || v_field
        from pg_catalog.jsonb_array_elements(
               case when pg_catalog.jsonb_typeof(v_list) = 'array' then v_list end) as i(item)
       where pg_catalog.jsonb_typeof(i.item -> 'id') = 'string');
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
                   when 'order' then v_group is not null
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

  -- The table. Of a field in a group every table that shows the group has it, and none is written otherwise;
  -- only the filters of one may name it, once for an item.
  if v_group is not null then
    select pg_catalog.count(*), pg_catalog.min(v.key) into v_found, v_id
      from pg_catalog.jsonb_each(v_views) as v(key, def)
     where v.def is distinct from v_views_before -> v.key;
    if v_found > 0 then
      v_view := v_views -> v_id;
      if v_found > 1
         or v_view -> 'type' is distinct from '"grid"'::pg_catalog.jsonb
         or v_view ->> 'record_type' is distinct from v_type
         or pg_catalog.jsonb_typeof(v_view -> 'filters') is distinct from 'array' then
        return;
      end if;
      v_list := (v_view -> 'filters') - v_items;
      if pg_catalog.jsonb_array_length(v_view -> 'filters') - pg_catalog.jsonb_array_length(v_list)
           <> (select pg_catalog.count(distinct i.path) from pg_catalog.unnest(v_items) as i(path)
                where v_view -> 'filters' ? i.path) then
        return;
      end if;
      v_view := case
        when v_list = '[]'::pg_catalog.jsonb and not v_views_before -> v_id ? 'filters'
          then v_view - 'filters'
        else pg_catalog.jsonb_set(v_view, array['filters'], v_list)
      end;
      v_views := pg_catalog.jsonb_set(v_views, array[v_id], v_view);
    end if;
    if v_views is distinct from v_views_before then
      return;
    end if;
  else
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
  end if;

  -- The roles.
  v_name := pg_catalog.jsonb_build_array(v_path);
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
    elsif not public.app_role_sees_field(p_after, v_role, v_type, v_path)
          or (v_readonly
              or v_role #> array['records', v_type] @> '["create"]'
              or v_role #> array['records', v_type] @> '["update"]') is not true then
      return;
    end if;

    v_was := v_roles_before -> v_id;
    foreach v_part in array array['hidden_fields', 'readonly_fields'] loop
      continue when not case v_part when 'hidden_fields' then v_hidden else v_readonly end;
      v_list := (v_role #> array[v_part, v_type]) - v_path;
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
                                     (v_role #> array['visible_fields', v_type]) - v_path);
    end if;
    v_left := v_left || pg_catalog.jsonb_build_object(v_id, v_role);
  end loop;
  if v_left is distinct from v_roles_before then
    return;
  end if;

  type := v_type;
  field := v_path;
  return next;
end
$fn$;

-- 3. A definition, or a part of one, without the place in the list at the end of the way; where there is no
-- list it is what it was. Closed to the application.
create function app_place_out(p_node pg_catalog.jsonb, p_way pg_catalog.text[], p_path pg_catalog.text)
returns pg_catalog.jsonb
language sql immutable
set search_path = ''
as $fn$
  select case
    when pg_catalog.jsonb_typeof(p_node #> p_way) = 'array'
      then pg_catalog.jsonb_set(p_node, p_way, (p_node #> p_way) - p_path)
    else p_node
  end
$fn$;

revoke all on function app_place_out(pg_catalog.jsonb, pg_catalog.text[], pg_catalog.text) from public;

-- 4. The one link whose places are other ones in the second definition, with the numbers that are added and the
-- one that goes, or no row when the two differ by anything else. Closed to the application. What may differ:
--   record_types.<type>.fields.<link>   max, and slot_labels with a name for each place. A name or a heading
--                                       that is new fits as that of a column (0032); a heading may also be one
--                                       another place had. The first time all are written: those that were
--                                       there are called by the name of the link and a number, however long
--   more places                         12 in all, those that are added in the columns of one table of the type,
--                                       once each, and nowhere else
--   one place less                      the last one, never with another added. It is out of every list that may
--                                       name it alone, and nothing else is: the columns, the extensions (one
--                                       without a field goes) and the arrangements of the tables of the type,
--                                       the imports of the type and its card
create function app_table_places_edited(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (type pg_catalog.text, field pg_catalog.text, added pg_catalog.int4[],
               removed pg_catalog.int4[])
language plpgsql immutable
set search_path = ''
as $fn$
declare
  c_parts constant pg_catalog.text[] := array['record_types', 'views', 'imports'];
  c_places constant pg_catalog.text[] := array['max', 'slot_labels'];
  c_number constant pg_catalog.text := '^[1-9][0-9]{0,3}$';
  -- Taken out of the documents once: every look into one of them unpacks all of it.
  v_types_before pg_catalog.jsonb := p_before -> 'record_types';
  v_types pg_catalog.jsonb := p_after -> 'record_types';
  v_views_before pg_catalog.jsonb := p_before -> 'views';
  v_views pg_catalog.jsonb := p_after -> 'views';
  v_imports pg_catalog.jsonb := p_before -> 'imports';
  v_languages pg_catalog.jsonb := p_after #> '{project,languages}';
  v_found pg_catalog.int8;
  v_type pg_catalog.text;
  v_field pg_catalog.text;
  v_was pg_catalog.jsonb;
  v_now pg_catalog.jsonb;
  v_card pg_catalog.jsonb;
  v_card_now pg_catalog.jsonb;
  v_names_before pg_catalog.jsonb;
  v_names pg_catalog.jsonb;
  v_standing pg_catalog.int4;
  v_count pg_catalog.int4;
  v_id pg_catalog.text;
  v_node pg_catalog.jsonb;
  v_way pg_catalog.text[];
  v_new pg_catalog.text[];
  v_path pg_catalog.text;
begin
  if pg_catalog.jsonb_typeof(p_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_after) is distinct from 'object' then
    return;
  end if;
  if p_before - c_parts <> p_after - c_parts
     or pg_catalog.jsonb_typeof(v_types_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_types) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_views_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_views) is distinct from 'object' then
    return;
  end if;

  -- The link.
  select pg_catalog.count(*), pg_catalog.min(t.key)
    into v_found, v_type
    from pg_catalog.jsonb_each(v_types_before) as t(key, def)
   where t.def is distinct from v_types -> t.key;
  if v_found <> 1 or v_types - v_type <> v_types_before - v_type then
    return;
  end if;
  v_was := v_types_before -> v_type;
  v_now := v_types -> v_type;
  if pg_catalog.jsonb_typeof(v_was) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_now) is distinct from 'object' then
    return;
  end if;
  v_card := v_was -> 'card_layout';
  v_card_now := v_now -> 'card_layout';
  if v_was - array['fields', 'card_layout'] <> v_now - array['fields', 'card_layout']
     or pg_catalog.jsonb_typeof(v_was -> 'fields') is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_now -> 'fields') is distinct from 'object' then
    return;
  end if;
  v_was := v_was -> 'fields';
  v_now := v_now -> 'fields';
  select pg_catalog.count(*), pg_catalog.min(f.key)
    into v_found, v_field
    from pg_catalog.jsonb_each(v_was) as f(key, def)
   where f.def is distinct from v_now -> f.key;
  if v_found <> 1 or v_now - v_field <> v_was - v_field then
    return;
  end if;
  v_was := v_was -> v_field;
  v_now := v_now -> v_field;
  if pg_catalog.jsonb_typeof(v_was) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_now) is distinct from 'object' then
    return;
  end if;
  v_names_before := v_was -> 'slot_labels';
  v_names := v_now -> 'slot_labels';
  if v_was - c_places <> v_now - c_places
     or v_now ->> 'type' is distinct from 'link'
     or v_now -> 'slots' is distinct from 'true'::pg_catalog.jsonb
     or pg_catalog.jsonb_typeof(v_was -> 'max') is distinct from 'number'
     or pg_catalog.jsonb_typeof(v_now -> 'max') is distinct from 'number'
     or pg_catalog.jsonb_typeof(v_names) is distinct from 'array'
     or pg_catalog.jsonb_typeof(coalesce(v_names_before, '[]')) <> 'array' then
    return;
  end if;
  if v_was ->> 'max' !~ c_number or v_now ->> 'max' !~ c_number then
    return;
  end if;
  v_standing := (v_was ->> 'max')::pg_catalog.int4;
  v_count := (v_now ->> 'max')::pg_catalog.int4;
  if pg_catalog.jsonb_array_length(v_names) <> v_count
     or pg_catalog.jsonb_array_length(v_names_before) <> v_standing
     or v_count > v_standing and v_count > 12
     or v_count < v_standing - 1 then
    return;
  end if;

  -- What they are called. One that is called as before may be called anything.
  if exists (
       select 1
         from pg_catalog.jsonb_array_elements(v_names) with ordinality as a(item, n)
        cross join lateral (select v_names_before -> (a.n - 1)::pg_catalog.int4 as item) as b
        where a.item is distinct from b.item
          and case
                when pg_catalog.jsonb_typeof(a.item) <> 'object' then true
                else a.item - array['group', 'label'] <> '{}'
                     or not (public.app_table_label_fits(a.item -> 'label', v_languages)
                             or (a.item -> 'label' = b.item -> 'label') is true
                             or v_names_before is null and a.n <= v_standing
                                and public.app_card_label_fits(a.item -> 'label', v_languages))
                     or a.item ? 'group'
                        and not public.app_table_label_fits(a.item -> 'group', v_languages)
                        and not exists (
                          select 1 from pg_catalog.jsonb_array_elements(v_names_before) as o(item)
                           where o.item -> 'group' = a.item -> 'group')
              end) then
    return;
  end if;

  if v_count >= v_standing then
    -- Where the new ones stand.
    if v_card_now is distinct from v_card or p_after -> 'imports' is distinct from v_imports then
      return;
    end if;
    if v_count = v_standing then
      if v_views <> v_views_before then
        return;
      end if;
    else
      v_new := array(select v_field || '[' || p.n::pg_catalog.text || ']'
                       from pg_catalog.generate_series(v_standing, v_count - 1) as p(n));
      select pg_catalog.count(*), pg_catalog.min(v.key)
        into v_found, v_id
        from pg_catalog.jsonb_each(v_views_before) as v(key, def)
       where v.def is distinct from v_views -> v.key;
      if v_found <> 1 or v_views - v_id <> v_views_before - v_id then
        return;
      end if;
      v_was := v_views_before -> v_id;
      v_node := v_views -> v_id;
      if pg_catalog.jsonb_typeof(v_was) is distinct from 'object'
         or pg_catalog.jsonb_typeof(v_node) is distinct from 'object' then
        return;
      end if;
      if v_node ->> 'type' is distinct from 'grid'
         or v_node ->> 'record_type' is distinct from v_type
         or v_node - 'columns' <> v_was - 'columns'
         or pg_catalog.jsonb_typeof(v_was -> 'columns') is distinct from 'array'
         or pg_catalog.jsonb_typeof(v_node -> 'columns') is distinct from 'array' then
        return;
      end if;
      if (v_node -> 'columns') - v_new <> v_was -> 'columns'
         or not v_node -> 'columns' ?& v_new
         or pg_catalog.jsonb_array_length(v_node -> 'columns')
              <> pg_catalog.jsonb_array_length(v_was -> 'columns') + (v_count - v_standing) then
        return;
      end if;
    end if;
  else
    -- What the definition of before says without the last one is worked out here, and nothing else may be said.
    v_path := v_field || '[' || v_count::pg_catalog.text || ']';
    for v_id, v_node in
      select v.key, v.def from pg_catalog.jsonb_each(v_views_before) as v(key, def)
       where v.def ->> 'type' = 'grid' and v.def ->> 'record_type' = v_type
    loop
      foreach v_way slice 1 in array array[['layout', 'order'], ['layout', 'hidden']] loop
        v_node := public.app_place_out(v_node, v_way, v_path);
      end loop;
      v_node := public.app_place_out(v_node, array['columns'], v_path);
      if exists (select 1 from pg_catalog.jsonb_array_elements(
                   case when pg_catalog.jsonb_typeof(v_node -> 'extensions') = 'array'
                        then v_node -> 'extensions' end) as e(entry)
                  where e.entry -> 'fields' ? v_path) then
        if exists (select 1 from pg_catalog.jsonb_array_elements(v_node -> 'extensions') as e(entry)
                    where e.entry -> 'fields' = pg_catalog.jsonb_build_array(v_path)
                      and e.entry ? 'filters') then
          return;
        end if;
        v_node := pg_catalog.jsonb_set(v_node, array['extensions'], (
          select coalesce(pg_catalog.jsonb_agg(public.app_place_out(e.entry, array['fields'], v_path)
                                               order by e.n), '[]')
            from pg_catalog.jsonb_array_elements(v_node -> 'extensions') with ordinality as e(entry, n)
           where e.entry -> 'fields' is distinct from pg_catalog.jsonb_build_array(v_path)));
      end if;
      v_views_before := pg_catalog.jsonb_set(v_views_before, array[v_id], v_node);
    end loop;
    if v_views <> v_views_before then
      return;
    end if;

    for v_id, v_node in
      select i.key, i.def
        from pg_catalog.jsonb_each(case when pg_catalog.jsonb_typeof(v_imports) = 'object'
                                        then v_imports end) as i(key, def)
       where i.def ->> 'record_type' = v_type and pg_catalog.jsonb_typeof(i.def -> 'columns') = 'object'
    loop
      v_imports := pg_catalog.jsonb_set(v_imports, array[v_id, 'columns'], (
        select coalesce(pg_catalog.jsonb_object_agg(c.heading, c.path), '{}')
          from pg_catalog.jsonb_each(v_node -> 'columns') as c(heading, path)
         where c.path <> pg_catalog.to_jsonb(v_path)));
    end loop;
    if p_after -> 'imports' is distinct from v_imports then
      return;
    end if;

    if v_card is not null then
      v_card := public.app_place_out(v_card, array['hidden'], v_path);
      for v_way in
        select array['tabs', (t.n - 1)::pg_catalog.text, 'boxes', (b.n - 1)::pg_catalog.text, 'fields']
          from pg_catalog.jsonb_array_elements(
                 case when pg_catalog.jsonb_typeof(v_card -> 'tabs') = 'array'
                      then v_card -> 'tabs' end) with ordinality as t(tab, n)
         cross join lateral pg_catalog.jsonb_array_elements(
                 case when pg_catalog.jsonb_typeof(t.tab -> 'boxes') = 'array'
                      then t.tab -> 'boxes' end) with ordinality as b(box, n)
         where b.box -> 'fields' ? v_path
      loop
        v_card := public.app_place_out(v_card, v_way, v_path);
      end loop;
    end if;
    if v_card_now is distinct from v_card then
      return;
    end if;
  end if;

  type := v_type;
  field := v_field;
  added := array(select p.n from pg_catalog.generate_series(v_standing, v_count - 1) as p(n));
  removed := case when v_count < v_standing then array[v_count] else '{}' end;
  return next;
end
$fn$;

revoke all on function app_table_places_edited(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 5. Whether something was ever written into one of these places of a link, of a record of the type: also what
-- was taken out again, and in a record that lies in the bin. The history and the undoing of an operation know
-- the place by its number, so nobody else may get it. A link of a place is never moved to another one: it is
-- closed and another is opened, so its row says it for good, and no history is read. placesWritten
-- (libs/engine/src/records/read/place-counts.ts) is the same. Not SECURITY DEFINER: it is asked in the scope of
-- a project, and sees nothing else.
create function app_place_is_written(p_project_id pg_catalog.uuid, p_type pg_catalog.text,
                                     p_field pg_catalog.text, p_places pg_catalog.int4[])
returns pg_catalog.bool
language plpgsql stable security invoker
set search_path = ''
as $fn$
begin
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_type is null then
    raise exception 'app: invalid argument p_type' using errcode = 'QK010';
  end if;
  if p_field is null then
    raise exception 'app: invalid argument p_field' using errcode = 'QK010';
  end if;
  if p_places is null then
    raise exception 'app: invalid argument p_places' using errcode = 'QK010';
  end if;
  return exists (
    select 1 from public.record_link as l
      join public.record as r on r.id = l.from_id and r.project_id = l.project_id
     where l.project_id = p_project_id
       and l.field = p_field
       and l.position = any (p_places)
       and r.type = p_type);
end
$fn$;

revoke all on function app_place_is_written(pg_catalog.uuid, pg_catalog.text, pg_catalog.text,
  pg_catalog.int4[]) from public;
grant execute on function app_place_is_written(pg_catalog.uuid, pg_catalog.text, pg_catalog.text,
  pg_catalog.int4[]) to qualitek_app_access;

-- 6. app_definition_activate_table as it was written in 0040, for all eight kinds of change. The person, the
-- lock, the conditions of the patch, those of what it takes back, and that the result of taking back is the
-- definition the current version was made from, are the same. 'activated', or, and then nothing is changed:
--   invalid_patch   anything 0040 lists under this name, where the step may now also be the places of a link
--   column_in_use   as in 0040, also of a field in a group
--   option_in_use   as in 0040
--   place_in_use    a place that is not there afterwards was written into: the one that is taken away, or, when
--                   the change is taken back, one of those it added. It is asked here because nobody writes a
--                   record while the lock is held. Names go back whatever was written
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
  -- Of the places of a link: whose they are, and those that are not there afterwards.
  v_places pg_catalog.record;
  v_gone pg_catalog.int4[] := '{}';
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
  if not v_is_listed then
    -- The question above found no row and left null.
    v_options := '{}';
    select * into v_places from public.app_table_places_edited(v_from, v_to);
    v_is_listed := found;
    if found then
      v_gone := case when v_patch.status = 'reverted' then v_places.added else v_places.removed end;
      if pg_catalog.cardinality(v_gone) > 0
         and public.app_place_is_written(
               p_project_id => p_project_id, p_type => v_places.type, p_field => v_places.field,
               p_places => v_gone) then
        outcome := 'place_in_use';
        return next;
        return;
      end if;
    end if;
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
