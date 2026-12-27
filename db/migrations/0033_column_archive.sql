-- Taking a column away from a table and bringing it back (decision 0031, "6b-2'nin tarifi", Adım 6): the
-- third and the fourth difference two versions may have, beside the added column (0031) and the name of
-- one (0032). No table is changed and none is locked: the server of before works with these functions as
-- it did.
--
-- The values stay in the records either way, so nobody asks here whether anything was written. What must
-- hold even if the server is wrong:
--   - only the one field goes or comes, and only the entries that lead to it leave the lists or return.
--     What stays keeps its order;
--   - what each role had of the field is worked out here, from the definition it leaves. Who gets it back
--     is decided by that alone, perhaps months later, so the word of the server is not taken for it;
--   - a field that comes back is seen by no role of another company that did not see it on that day.
-- Whether a rule, a metric or a formula still uses the field is asked by the server alone, and so is
-- where in a list an entry comes back.
--
-- What is absent, null or of another kind than it should be must never let a change through: whatever is
-- not true is refused. The functions follow the rules at the top of 0008. No package, table or role is
-- named here (rule 1).

-- 1. Whether a role sees a field, from what the definition says of the role: the module of the type is
-- in the project and of the role, it reads the records, the field is not hidden by name, and stands in
-- its list of visible fields where there is one. Not asked: which of the records it sees, and what hides
-- a field that is worked out from another. roleSeesField (libs/engine/src/tables/field-seen.ts) is the
-- same; both are tested with tools/fixtures/field_seen.json. p_role: the role itself, not its id. Never
-- null. Closed to the application.
create function app_role_sees_field(p_definition pg_catalog.jsonb, p_role pg_catalog.jsonb,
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
    and (p_role #> array['hidden_fields', p_type] @> pg_catalog.jsonb_build_array(p_field))
          is not true
    and case
          when pg_catalog.jsonb_typeof(p_role -> 'visible_fields') = 'object'
               and p_role -> 'visible_fields' ? p_type
            then p_role #> array['visible_fields', p_type] @> pg_catalog.jsonb_build_array(p_field)
          else true
        end, false)
    from (select p_definition #> array['record_types', p_type, 'module'] as module) as m
$fn$;

revoke all on function app_role_sees_field(pg_catalog.jsonb, pg_catalog.jsonb, pg_catalog.text,
  pg_catalog.text) from public;

-- 2. Whether the second list is the first one without some of the texts that lead to the field: all the
-- rest is there, in the same order. An entry may be an object (a group that opens folded): it leads to
-- no field, so it stays as it is.
-- p_own: the paths of the list begin at the records the field is of. Then the field itself leads to it,
-- what is asked of its value (<field>.label), and a path that comes to it past a link. In a list of other
-- records only the last: the same name at the beginning is a field of theirs. That the name past a link
-- is this field and not one of a third type is not known here ("Bilinen sınırlar").
-- Never null. Closed to the application.
create function app_only_lost(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb,
                              p_field pg_catalog.text, p_own pg_catalog.bool)
returns pg_catalog.bool
language plpgsql immutable
set search_path = ''
as $fn$
declare
  v_entry pg_catalog.jsonb;
  -- The entry of the second list that is looked for.
  v_at pg_catalog.int4 := 0;
begin
  if pg_catalog.jsonb_typeof(p_before) is distinct from 'array'
     or pg_catalog.jsonb_typeof(p_after) is distinct from 'array' then
    return false;
  end if;
  for v_entry in
    select e.entry from pg_catalog.jsonb_array_elements(p_before) with ordinality as e(entry, n)
     order by e.n
  loop
    if v_entry is not distinct from p_after -> v_at then
      v_at := v_at + 1;
    elsif pg_catalog.jsonb_typeof(v_entry) <> 'string'
          or not exists (
            select 1
              from pg_catalog.unnest(pg_catalog.string_to_array(v_entry #>> '{}', '.'))
                     with ordinality as s(step, n)
             -- One place of several: welders[0].
             where pg_catalog.regexp_replace(s.step, '\[[0-9]+\]$', '') = p_field
               and (s.n > 1 or p_own)) then
      return false;
    end if;
  end loop;
  return v_at = pg_catalog.jsonb_array_length(p_after);
end
$fn$;

revoke all on function app_only_lost(pg_catalog.jsonb, pg_catalog.jsonb, pg_catalog.text,
  pg_catalog.bool) from public;

-- 3. The same of what other modules have added to a table or a form, {module, fields, filters} each: its
-- lists lose the field; filters goes when it is empty, and the whole when no field is left and no filter
-- of another one. The order stays. Null twice, both without any, is the same. Never null. Closed to the
-- application.
create function app_only_lost_extensions(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb,
                                         p_field pg_catalog.text, p_own pg_catalog.bool)
returns pg_catalog.bool
language plpgsql immutable
set search_path = ''
as $fn$
declare
  c_lists constant pg_catalog.text[] := array['fields', 'filters'];
  v_was pg_catalog.jsonb;
  v_now pg_catalog.jsonb;
  v_at pg_catalog.int4 := 0;
  v_stays pg_catalog.bool;
begin
  if p_before is null and p_after is null then
    return true;
  end if;
  if pg_catalog.jsonb_typeof(p_before) is distinct from 'array'
     or pg_catalog.jsonb_typeof(p_after) is distinct from 'array' then
    return false;
  end if;
  for v_was in
    select e.entry from pg_catalog.jsonb_array_elements(p_before) with ordinality as e(entry, n)
     order by e.n
  loop
    if pg_catalog.jsonb_typeof(v_was) <> 'object' then
      return false;
    end if;
    v_now := p_after -> v_at;
    v_stays := case
      when pg_catalog.jsonb_typeof(v_now) is distinct from 'object' then false
      when v_now = v_was then true
      else v_now - c_lists = v_was - c_lists
           and v_now -> 'fields' <> '[]'
           and public.app_only_lost(v_was -> 'fields', v_now -> 'fields', p_field, p_own)
           and case
                 when v_was ? 'filters'
                   then public.app_only_lost(v_was -> 'filters', coalesce(v_now -> 'filters', '[]'),
                                             p_field, p_own)
                 else not v_now ? 'filters'
               end
    end;
    if v_stays then
      v_at := v_at + 1;
    elsif (v_was - 'module' - c_lists = '{}'
           and v_was -> 'fields' <> '[]'
           and public.app_only_lost(v_was -> 'fields', '[]', p_field, p_own)
           and public.app_only_lost(coalesce(v_was -> 'filters', '[]'), '[]', p_field, p_own))
            is not true then
      return false;
    end if;
  end loop;
  return v_at = pg_catalog.jsonb_array_length(p_after);
end
$fn$;

revoke all on function app_only_lost_extensions(pg_catalog.jsonb, pg_catalog.jsonb, pg_catalog.text,
  pg_catalog.bool) from public;

-- 4. What taking a column away and bringing it back have in common, whichever way it goes: p_with has
-- the field among the fields of a type, p_without has it in archived_fields of that type. The field, what
-- p_with says it is, and what the archive of p_without holds of it; or no row when the two differ, but
-- for the roles, by anything else. What may differ:
--   record_types.<type>    the field and its place in the archive; it is no link, no table, not required,
--                          not of the number of the record nor whose it is, and names no roles itself. An
--                          archive with nothing in it is the same as none
--   views                  a table: columns, filters, extensions; a form: the fields of its sections,
--                          extensions; a queue: columns. Only what app_only_lost says yes to. An empty
--                          list of filters is the same as none. Not one key of another kind of view
--   imports.<any>.columns  headings under which the field was read
-- Of the entry in the archive only the parts are looked at here. The roles are for the two below. Closed
-- to the application.
create function app_table_moved_field(p_with pg_catalog.jsonb, p_without pg_catalog.jsonb)
returns table (type pg_catalog.text, field pg_catalog.text, def pg_catalog.jsonb,
               archived pg_catalog.jsonb)
language plpgsql immutable
set search_path = ''
as $fn$
declare
  c_parts constant pg_catalog.text[] := array['record_types', 'views', 'imports', 'roles'];
  -- Taken out of the documents once: every look into one of them unpacks all of it.
  v_types_with pg_catalog.jsonb := p_with -> 'record_types';
  v_types pg_catalog.jsonb := p_without -> 'record_types';
  v_views pg_catalog.jsonb := p_without -> 'views';
  v_imports pg_catalog.jsonb := p_without -> 'imports';
  v_found pg_catalog.int8;
  v_type pg_catalog.text;
  v_field pg_catalog.text;
  v_type_def pg_catalog.jsonb;
  v_def pg_catalog.jsonb;
  v_archived pg_catalog.jsonb;
  v_id pg_catalog.text;
  v_was pg_catalog.jsonb;
  v_now pg_catalog.jsonb;
  v_lists pg_catalog.text[];
  v_own pg_catalog.bool;
begin
  if pg_catalog.jsonb_typeof(p_with) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_without) is distinct from 'object' then
    return;
  end if;
  if p_with - c_parts <> p_without - c_parts
     or pg_catalog.jsonb_typeof(v_types_with) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_types) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_with -> 'views') is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_views) is distinct from 'object' then
    return;
  end if;

  -- The field.
  select pg_catalog.count(*), pg_catalog.min(t.key), pg_catalog.min(f.key)
    into v_found, v_type, v_field
    from pg_catalog.jsonb_each(v_types_with) as t(key, def)
   cross join lateral pg_catalog.jsonb_each(
     case when pg_catalog.jsonb_typeof(t.def -> 'fields') = 'object' then t.def -> 'fields' end)
     as f(key, def)
   where (v_types #> array[t.key, 'fields'] ? f.key) is not true;
  if v_found <> 1 then
    return;
  end if;
  v_type_def := v_types_with -> v_type;
  v_def := v_type_def #> array['fields', v_field];
  v_archived := v_types #> array[v_type, 'archived_fields', v_field];
  if pg_catalog.jsonb_typeof(v_def) <> 'object'
     or pg_catalog.jsonb_typeof(v_def -> 'type') is distinct from 'string'
     or v_def ->> 'type' in ('link', 'table')
     or coalesce(v_def -> 'required', 'false') <> 'false'
     or v_def ?| array['editable_by', 'roles']
     or pg_catalog.jsonb_typeof(coalesce(v_type_def -> 'key', '[]')) <> 'array'
     or v_type_def -> 'key' ? v_field
     or pg_catalog.jsonb_typeof(coalesce(v_type_def -> 'party_field', '""')) <> 'string'
     or v_type_def ->> 'party_field' = v_field
     or pg_catalog.jsonb_typeof(v_archived) is distinct from 'object' then
    return;
  end if;
  if pg_catalog.jsonb_typeof(v_archived -> 'places') is distinct from 'array'
     or not v_archived ?& array['field', 'roles']
     or v_archived - array['field', 'places', 'roles'] <> '{}'
     or pg_catalog.jsonb_typeof(coalesce(v_type_def -> 'archived_fields', '{}')) <> 'object'
     or v_type_def -> 'archived_fields' ? v_field then
    return;
  end if;
  if v_types #> array[v_type, 'archived_fields']
       is distinct from coalesce(v_type_def -> 'archived_fields', '{}')
                          || pg_catalog.jsonb_build_object(v_field, v_archived)
     or v_types #- array[v_type, 'archived_fields']
          is distinct from v_types_with #- array[v_type, 'fields', v_field]
                                        #- array[v_type, 'archived_fields'] then
    return;
  end if;

  -- The views.
  if exists (select 1 from pg_catalog.jsonb_object_keys(v_views) as v(id)
              where not p_with -> 'views' ? v.id) then
    return;
  end if;
  for v_id, v_was in
    select v.key, v.def from pg_catalog.jsonb_each(p_with -> 'views') as v(key, def)
     where v.def is distinct from v_views -> v.key
  loop
    v_now := v_views -> v_id;
    if pg_catalog.jsonb_typeof(v_was) <> 'object'
       or pg_catalog.jsonb_typeof(v_now) is distinct from 'object' then
      return;
    end if;
    v_lists := case v_was ->> 'type'
      when 'grid' then array['columns', 'filters', 'extensions']
      when 'form' then array['sections', 'extensions']
      when 'queue' then array['columns']
    end;
    if v_lists is null or v_was - v_lists <> v_now - v_lists then
      return;
    end if;
    -- A queue is of the records of its workflow.
    v_own := (case v_was ->> 'type'
      when 'queue' then p_with #>> array['workflows', v_was ->> 'workflow', 'record_type']
      else v_was ->> 'record_type'
    end) is not distinct from v_type;

    if 'columns' = any (v_lists)
       and v_was -> 'columns' is distinct from v_now -> 'columns'
       and not public.app_only_lost(v_was -> 'columns', v_now -> 'columns', v_field, v_own) then
      return;
    end if;
    if 'filters' = any (v_lists)
       and v_was -> 'filters' is distinct from v_now -> 'filters'
       and not public.app_only_lost(v_was -> 'filters', coalesce(v_now -> 'filters', '[]'), v_field,
                                    v_own) then
      return;
    end if;
    if 'extensions' = any (v_lists)
       and not public.app_only_lost_extensions(v_was -> 'extensions', v_now -> 'extensions', v_field,
                                               v_own) then
      return;
    end if;
    if 'sections' = any (v_lists) and v_was -> 'sections' is distinct from v_now -> 'sections' then
      if pg_catalog.jsonb_typeof(v_was -> 'sections') is distinct from 'array'
         or pg_catalog.jsonb_typeof(v_now -> 'sections') is distinct from 'array' then
        return;
      end if;
      if exists (
           select 1
             from pg_catalog.jsonb_array_elements(v_was -> 'sections') with ordinality as b(section, n)
             full join pg_catalog.jsonb_array_elements(v_now -> 'sections') with ordinality
                         as a(section, n) on a.n = b.n
            where b.section is distinct from a.section
              and case
                    when pg_catalog.jsonb_typeof(b.section) = 'object'
                         and pg_catalog.jsonb_typeof(a.section) = 'object'
                      then b.section - 'fields' <> a.section - 'fields'
                           or not public.app_only_lost(b.section -> 'fields', a.section -> 'fields',
                                                       v_field, v_own)
                    else true
                  end) then
        return;
      end if;
    end if;
  end loop;

  -- The imports. The columns are an object there, <heading>: <path>, without an order.
  if p_with -> 'imports' is distinct from v_imports then
    if pg_catalog.jsonb_typeof(p_with -> 'imports') is distinct from 'object'
       or pg_catalog.jsonb_typeof(v_imports) is distinct from 'object' then
      return;
    end if;
    if exists (select 1 from pg_catalog.jsonb_object_keys(v_imports) as i(id)
                where not p_with -> 'imports' ? i.id) then
      return;
    end if;
    for v_id, v_was in
      select i.key, i.def from pg_catalog.jsonb_each(p_with -> 'imports') as i(key, def)
       where i.def is distinct from v_imports -> i.key
    loop
      v_now := v_imports -> v_id;
      if pg_catalog.jsonb_typeof(v_was) <> 'object'
         or pg_catalog.jsonb_typeof(v_now) is distinct from 'object' then
        return;
      end if;
      if v_was - 'columns' <> v_now - 'columns'
         or pg_catalog.jsonb_typeof(v_was -> 'columns') is distinct from 'object'
         or pg_catalog.jsonb_typeof(v_now -> 'columns') is distinct from 'object' then
        return;
      end if;
      if exists (select 1 from pg_catalog.jsonb_each(v_now -> 'columns') as c(heading, path)
                  where c.path is distinct from v_was #> array['columns', c.heading])
         or not public.app_only_lost(
              (select coalesce(pg_catalog.jsonb_agg(c.path), '[]')
                 from pg_catalog.jsonb_each(v_was -> 'columns') as c(heading, path)
                where not v_now -> 'columns' ? c.heading), '[]', v_field,
              v_was ->> 'record_type' is not distinct from v_type) then
        return;
      end if;
    end loop;
  end if;

  type := v_type;
  field := v_field;
  def := v_def;
  archived := v_archived;
  return next;
end
$fn$;

revoke all on function app_table_moved_field(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 5. The one field that went into the archive, or no row when the two definitions differ by anything
-- else. Beside 4: the archive holds the field as it was; its name left the lists of the roles, which stay
-- when they are empty (a list of visible fields with nothing in it shows nothing, none shows everything),
-- and nothing else of a role changed; and what the archive says of the roles is what the definition of
-- before says of them, of every one, worked out here. Closed to the application.
create function app_table_archived_field(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (type pg_catalog.text, field pg_catalog.text)
language plpgsql immutable
set search_path = ''
as $fn$
declare
  c_lists constant pg_catalog.text[] := array['hidden_fields', 'readonly_fields', 'visible_fields'];
  v_roles pg_catalog.jsonb := p_before -> 'roles';
  v_moved pg_catalog.record;
  v_name pg_catalog.jsonb;
  v_id pg_catalog.text;
  v_role pg_catalog.jsonb;
  v_list pg_catalog.text;
  v_in pg_catalog.jsonb;
  v_left pg_catalog.jsonb := '{}';
  v_had pg_catalog.jsonb := '{}';
begin
  select * into v_moved from public.app_table_moved_field(p_before, p_after);
  if not found
     or v_moved.archived -> 'field' <> v_moved.def
     or pg_catalog.jsonb_typeof(v_roles) is distinct from 'object' then
    return;
  end if;
  v_name := pg_catalog.jsonb_build_array(v_moved.field);
  for v_id, v_role in select r.key, r.role from pg_catalog.jsonb_each(v_roles) as r(key, role) loop
    v_had := v_had || pg_catalog.jsonb_build_object(v_id, pg_catalog.jsonb_build_object(
      'sees', public.app_role_sees_field(p_before, v_role, v_moved.type, v_moved.field),
      'listed', coalesce(pg_catalog.jsonb_typeof(v_role -> 'visible_fields') = 'object'
                         and v_role -> 'visible_fields' ? v_moved.type, false)));
    v_in := '[]';
    foreach v_list in array c_lists loop
      if v_role #> array[v_list, v_moved.type] @> v_name then
        v_in := v_in || pg_catalog.to_jsonb(v_list);
        v_role := pg_catalog.jsonb_set(v_role, array[v_list, v_moved.type],
                                       (v_role #> array[v_list, v_moved.type]) - v_moved.field);
      end if;
    end loop;
    v_had := pg_catalog.jsonb_set(v_had, array[v_id, 'in'], v_in);
    v_left := v_left || pg_catalog.jsonb_build_object(v_id, v_role);
  end loop;
  if v_left is distinct from p_after -> 'roles' or v_had <> v_moved.archived -> 'roles' then
    return;
  end if;
  type := v_moved.type;
  field := v_moved.field;
  return next;
end
$fn$;

revoke all on function app_table_archived_field(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 6. The one field that came out of the archive, or no row when the two definitions differ by anything
-- else. Beside 4, the other way round: the field is what the archive held, but for another name that fits
-- (app_table_label_fits); and to the roles only its name was added, in their lists of its type:
--   hidden_fields     wherever the archive says it stood; to hide it from one more role is allowed
--   readonly_fields   where the archive says it stood, and nowhere else
--   visible_fields    only in a list that is there, for one that is born shows nothing else any more; and
--                     only where the archive says it stood, or in one the role of the main contractor and
--                     of the whole project got since. Not always then: a field that is hidden because of
--                     what it is worked out from cannot stand there
-- And whoever is not surely of the main contractor and of the whole project (isOutsideRole in
-- libs/engine/src/tables, as in app_table_added_field), and sees the field now, saw it on the day it went.
-- From such a role that is not in the archive a field that was added in the project is hidden by name, as
-- when it was added: also from one that does not read the type today. Closed to the application.
create function app_table_restored_field(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (type pg_catalog.text, field pg_catalog.text)
language plpgsql immutable
set search_path = ''
as $fn$
declare
  c_lists constant pg_catalog.text[] := array['hidden_fields', 'readonly_fields', 'visible_fields'];
  v_roles_before pg_catalog.jsonb := p_before -> 'roles';
  v_roles pg_catalog.jsonb := p_after -> 'roles';
  v_moved pg_catalog.record;
  v_field pg_catalog.jsonb;
  v_name pg_catalog.jsonb;
  v_id pg_catalog.text;
  v_was pg_catalog.jsonb;
  v_role pg_catalog.jsonb;
  -- What the archive says of the role; null: it was not there.
  v_had pg_catalog.jsonb;
  v_inside pg_catalog.bool;
  v_list pg_catalog.text;
  v_stood pg_catalog.bool;
  v_now pg_catalog.jsonb;
begin
  select * into v_moved from public.app_table_moved_field(p_after, p_before);
  if not found then
    return;
  end if;
  v_field := v_moved.archived -> 'field';
  if pg_catalog.jsonb_typeof(v_field) <> 'object'
     or pg_catalog.jsonb_typeof(v_moved.archived -> 'roles') <> 'object'
     or pg_catalog.jsonb_typeof(v_roles_before) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_roles) is distinct from 'object' then
    return;
  end if;
  if v_moved.def <> v_field
     and (v_moved.def - 'label' <> v_field - 'label'
          or not public.app_table_label_fits(v_moved.def -> 'label',
                                             p_after #> '{project,languages}'))
     or exists (select 1 from pg_catalog.jsonb_object_keys(v_roles) as r(id)
                 where not v_roles_before ? r.id) then
    return;
  end if;

  v_name := pg_catalog.jsonb_build_array(v_moved.field);
  for v_id, v_was in select r.key, r.role from pg_catalog.jsonb_each(v_roles_before) as r(key, role)
  loop
    v_role := v_roles -> v_id;
    if pg_catalog.jsonb_typeof(v_was) <> 'object'
       or pg_catalog.jsonb_typeof(v_role) is distinct from 'object' then
      return;
    end if;
    v_had := v_moved.archived #> array['roles', v_id];
    v_inside := (v_role ->> 'party_scope' = 'all' and v_role ->> 'party_kind' = 'main_contractor')
                  is true;

    foreach v_list in array c_lists loop
      v_stood := (v_had -> 'in' @> pg_catalog.to_jsonb(array[v_list])) is true;
      v_now := v_role #> array[v_list, v_moved.type];
      if (v_now @> v_name) is not true then
        if v_stood and v_list <> 'visible_fields' then
          return;
        end if;
        continue;
      end if;
      if v_list = 'readonly_fields' and not v_stood
         or v_list = 'visible_fields'
            and (v_was #> array[v_list, v_moved.type] is null
                 or not v_stood
                    and (not v_inside or v_had -> 'listed' is not distinct from 'true')) then
        return;
      end if;
      -- Without the name it must be the list of before; then it is that one with the name.
      if v_now - v_moved.field
           is distinct from coalesce(v_was #> array[v_list, v_moved.type], '[]')
         or pg_catalog.jsonb_typeof(coalesce(v_was -> v_list, '{}')) <> 'object' then
        return;
      end if;
      v_was := v_was || pg_catalog.jsonb_build_object(v_list,
        coalesce(v_was -> v_list, '{}') || pg_catalog.jsonb_build_object(v_moved.type, v_now));
    end loop;
    if v_role <> v_was then
      return;
    end if;

    if not v_inside
       and (public.app_role_sees_field(p_after, v_role, v_moved.type, v_moved.field)
              and v_had -> 'sees' is distinct from 'true'
            or v_moved.def -> 'custom' is not distinct from 'true'
              and pg_catalog.jsonb_typeof(v_had) is distinct from 'object'
              and (v_role #> array['hidden_fields', v_moved.type] @> v_name) is not true) then
      return;
    end if;
  end loop;
  type := v_moved.type;
  field := v_moved.field;
  return next;
end
$fn$;

revoke all on function app_table_restored_field(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 7. app_definition_activate_table as it was written in 0032, for all four kinds of change. The person,
-- the lock, the conditions of the patch, those of what it takes back, and that the result of taking back
-- is the definition the current version was made from, are the same. 'activated', or, and then nothing is
-- changed:
--   invalid_patch   anything 0032 lists under this name, where the step may now also be a column that was
--                   taken away or came back; and a column that is added under the id of one in the archive
--                   of the type: what was written into that one would be read as its own
--   column_in_use   as in 0032: only when a column that was added is taken back. A column that went into
--                   the archive or came out of it keeps its values whichever way it goes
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
