-- Two functions of 0026 that look up one row after the other, written anew so that they cost the same
-- whatever the database believes about the size of a project (decision 0019 §4, "Saklanan sorgu planı").
--
-- Row level security adds "project_id = the project of the scope" to every lookup. Right after a large
-- import the statistics do not know the project yet: the database takes it for a project with one record,
-- finds the index of the project as good as the primary key, and reads every record of the project for
-- each row it is asked for. In a project with 7,000 records locking 1,000 of them took 0.6 to 1.5
-- seconds instead of 0.02, and it grows with the project.
--
-- Now each table is read once for all rows together, by a list of ids: a wrong plan reads the project
-- once and not a thousand times. What is asked, what is refused and with which words stays as it was.
-- Only the two functions are replaced, at the moment the migration commits: no table is locked and no
-- row is read, and there is no moment in which a change is written without being asked.

-- 1. Locks the rows of records, as 0026 says it: in the order of their ids, each with the strongest of
-- what is asked for it. New is only how a row is found: by its place in the table (ctid), read before
-- for all of them. A row that was written since stands in another place, and is then found by its id.
create or replace function app_lock_records(p_record_ids pg_catalog.uuid[],
                                            p_strengths pg_catalog.text[], p_wait pg_catalog.bool)
returns pg_catalog.int4
language plpgsql volatile security invoker
set search_path = ''
as $fn$
declare
  v_ask pg_catalog.record;
  v_places pg_catalog.jsonb;
  v_place pg_catalog.tid;
  v_locked pg_catalog.int4 := 0;
begin
  if p_record_ids is null or pg_catalog.array_position(p_record_ids, null) is not null then
    raise exception 'app: invalid argument p_record_ids' using errcode = 'QK010';
  end if;
  if p_strengths is null
     or pg_catalog.cardinality(p_strengths) <> pg_catalog.cardinality(p_record_ids)
     or exists (select 1 from pg_catalog.unnest(p_strengths) as s (strength)
                 where s.strength is null
                    or s.strength not in ('update', 'no key update', 'key share')) then
    raise exception 'app: invalid argument p_strengths' using errcode = 'QK010';
  end if;
  if p_wait is null then
    raise exception 'app: invalid argument p_wait' using errcode = 'QK010';
  end if;

  select pg_catalog.jsonb_object_agg(r.id, r.ctid::pg_catalog.text) into v_places
    from public.record as r where r.id = any (p_record_ids);

  for v_ask in
    select a.id,
           pg_catalog.bool_or(a.strength = 'update') as for_update,
           pg_catalog.bool_or(a.strength = 'no key update') as for_no_key_update
      from rows from (pg_catalog.unnest(p_record_ids), pg_catalog.unnest(p_strengths))
           as a (id, strength)
     group by a.id
     order by a.id
  loop
    v_place := (v_places operator(pg_catalog.->>) v_ask.id::pg_catalog.text)::pg_catalog.tid;
    -- there was none a moment ago; whoever waited for a row before this one asks once more
    continue when v_place is null and not p_wait;
    if v_ask.for_update and p_wait then
      perform 1 from public.record as r where r.ctid = v_place and r.id = v_ask.id for update;
    elsif v_ask.for_update then
      perform 1 from public.record as r where r.ctid = v_place and r.id = v_ask.id for update nowait;
    elsif v_ask.for_no_key_update and p_wait then
      perform 1 from public.record as r where r.ctid = v_place and r.id = v_ask.id for no key update;
    elsif v_ask.for_no_key_update then
      perform 1 from public.record as r where r.ctid = v_place and r.id = v_ask.id for no key update nowait;
    elsif p_wait then
      perform 1 from public.record as r where r.ctid = v_place and r.id = v_ask.id for key share;
    else
      perform 1 from public.record as r where r.ctid = v_place and r.id = v_ask.id for key share nowait;
    end if;
    if found then
      v_locked := v_locked + 1;
      continue;
    end if;
    if v_ask.for_update and p_wait then
      perform 1 from public.record as r where r.id = v_ask.id for update;
    elsif v_ask.for_update then
      perform 1 from public.record as r where r.id = v_ask.id for update nowait;
    elsif v_ask.for_no_key_update and p_wait then
      perform 1 from public.record as r where r.id = v_ask.id for no key update;
    elsif v_ask.for_no_key_update then
      perform 1 from public.record as r where r.id = v_ask.id for no key update nowait;
    elsif p_wait then
      perform 1 from public.record as r where r.id = v_ask.id for key share;
    else
      perform 1 from public.record as r where r.id = v_ask.id for key share nowait;
    end if;
    if found then
      v_locked := v_locked + 1;
    end if;
  end loop;
  return v_locked;
end
$fn$;

-- 2. That a change is about its own record, as 0026 says it. New is only that the rows a statement
-- names are read table by table into one value, and each change finds its own in it: once more no join,
-- whose plan would be kept for the connection.
create or replace function record_change_belongs() returns trigger
language plpgsql volatile security invoker
set search_path = ''
as $fn$
declare
  v_ids pg_catalog.uuid[];
  v_found pg_catalog.jsonb;
begin
  if exists (
    select 1
      from (select distinct n.project_id, n.operation_id from new_rows as n) as n
     where (select o.definition_version_id from public.operation as o
             where o.id = n.operation_id and o.project_id = n.project_id) is null) then
    raise exception 'record_change: its operation names no version of the definition'
      using errcode = 'QK020';
  end if;

  select pg_catalog.array_agg(distinct n.record_id) into v_ids from new_rows as n;
  select coalesce(pg_catalog.jsonb_object_agg(
           r.id, pg_catalog.jsonb_build_array(r.project_id, r.type)), '{}') into v_found
    from public.record as r where r.id = any (v_ids);
  if exists (
    select 1 from new_rows as n
     where v_found operator(pg_catalog.->) n.record_id::pg_catalog.text
           is distinct from pg_catalog.jsonb_build_array(n.project_id, n.record_type)) then
    raise exception 'record_change: record_type is not the type of the record'
      using errcode = 'QK020';
  end if;

  -- a table row and its cells: the only items with a hyphen beside an assignment
  select pg_catalog.array_agg(distinct n.item::pg_catalog.uuid) into v_ids
    from new_rows as n
   where case when n.path <> '@assigned_party' then n.item like '%-%' end;
  if v_ids is not null then
    select coalesce(pg_catalog.jsonb_object_agg(
             w.id, pg_catalog.jsonb_build_array(w.project_id, w.record_id, w.field)), '{}') into v_found
      from public.record_row as w where w.id = any (v_ids);
    if exists (
      select 1 from new_rows as n
       where n.path <> '@assigned_party' and n.item like '%-%'
         and v_found operator(pg_catalog.->) n.item
             is distinct from pg_catalog.jsonb_build_array(
               n.project_id, n.record_id, pg_catalog.split_part(n.path, '.', 1))) then
      raise exception 'record_change: item is not a table row of this field of the record'
        using errcode = 'QK020';
    end if;
  end if;

  select pg_catalog.array_agg(distinct n.item::pg_catalog.uuid) into v_ids
    from new_rows as n where n.path = '@assigned_party';
  if v_ids is not null then
    select coalesce(pg_catalog.jsonb_object_agg(
             a.id, pg_catalog.jsonb_build_array(a.project_id, a.record_id, a.party_id)), '{}')
      into v_found
      from public.record_assignment as a where a.id = any (v_ids);
    if exists (
      select 1 from new_rows as n
       where n.path = '@assigned_party'
         and v_found operator(pg_catalog.->) n.item
             is distinct from pg_catalog.jsonb_build_array(
               n.project_id, n.record_id, coalesce(n.old_value, n.new_value))) then
      raise exception 'record_change: item is not an assignment of the record to this party'
        using errcode = 'QK020';
    end if;
  end if;

  -- The foreign key asked whose link it is. The value of an extra field is no { id, position }. Which
  -- field a link of a group is kept under is not written here: only its target is asked.
  select pg_catalog.array_agg(distinct n.link_id) into v_ids
    from new_rows as n where n.link_id is not null;
  if v_ids is not null then
    select coalesce(pg_catalog.jsonb_object_agg(
             l.id, pg_catalog.jsonb_build_array(l.project_id, l.field, l.to_id)), '{}') into v_found
      from public.record_link as l where l.id = any (v_ids);
    if exists (
      select 1
        from (select n.project_id, n.item, n.path, coalesce(n.old_value, n.new_value) as value,
                     v_found operator(pg_catalog.->) n.link_id::pg_catalog.text as link
                from new_rows as n where n.link_id is not null) as n
       where (n.link operator(pg_catalog.->>) 0 = n.project_id::pg_catalog.text
              and (n.item is not null
                   or n.link operator(pg_catalog.->>) 1 = pg_catalog.split_part(n.path, '.', 1))
              and ((n.item is null and n.path like '%.%')
                   or n.link operator(pg_catalog.->>) 2 = n.value operator(pg_catalog.->>) 'id'))
             is not true) then
      raise exception 'record_change: link_id is not a link of this field to the record in the value'
        using errcode = 'QK020';
    end if;
  end if;
  return null;
end
$fn$;
