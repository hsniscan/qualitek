-- A company that an upload opened and its undoing closed is opened again when a record that names it is there
-- again (decision 0034 §4; the owner's answer of 1 January 2027): brought back from the bin, or given its old
-- value again by an undoing. What a live record names is not closed.

-- 1. Which of these parties live records name, as app_parties_in_use asked it in 0046, and the rows of a table
-- and what a link carries as well: those stand in rows of their own. p_record_ids: only these records; empty:
-- all of the project.
create function app_parties_named(p_project_id pg_catalog.uuid, p_party_ids pg_catalog.uuid[],
                                  p_record_ids pg_catalog.uuid[])
returns pg_catalog.uuid[]
language sql stable
set search_path = ''
as $fn$
  -- Which fields may name a party the definition says, those that were taken away and may come back included;
  -- so each record is read once, however many the parties are. Inside a group or a table the names are looked
  -- for at any depth. Materialized: a project the statistics do not know yet would have its definition read
  -- with each record.
  with places as materialized (
    select dt.key as type, df.key as field,
           coalesce(df.value ->> 'type', df.value #>> '{field,type}') is distinct from 'party' as is_deep
      from public.project as pr
      join public.definition_version as dv
        on dv.id = pr.current_definition_id and dv.project_id = pr.id
     cross join lateral pg_catalog.jsonb_each(dv.document -> 'record_types') as dt
     cross join lateral (
       select * from pg_catalog.jsonb_each(dt.value -> 'fields')
        union all select * from pg_catalog.jsonb_each(dt.value -> 'field_groups')
        union all select * from pg_catalog.jsonb_each(dt.value -> 'archived_fields')) as df
     where pr.id = p_project_id
       and pg_catalog.jsonb_path_exists(df.value, '$.** ? (@.type == "party")'))
  select array(
    select x.id
      from public.record as rc
     cross join lateral (values (rc.party_id), (rc.second_party_id)) as x (id)
     where rc.project_id = p_project_id and rc.deleted_at is null and x.id = any (p_party_ids)
       and (p_record_ids is null or rc.id = any (p_record_ids))
    union
    select v.id::pg_catalog.uuid
      from places as pl
      join public.record as rc
        on rc.project_id = p_project_id and rc.type = pl.type and rc.deleted_at is null
           and rc.data operator(pg_catalog.?) pl.field
           and (p_record_ids is null or rc.id = any (p_record_ids))
     cross join lateral (
       select rc.data ->> pl.field as id where not pl.is_deep
        union all
       select x.value #>> '{}'
         from pg_catalog.jsonb_path_query(rc.data -> pl.field, '$.** ? (@.type() == "string")') as x (value)
        where pl.is_deep) as v
     where v.id = any (p_party_ids::pg_catalog.text[])
    union
    select (x.value #>> '{}')::pg_catalog.uuid
      from places as pl
      join public.record as rc
        on rc.project_id = p_project_id and rc.type = pl.type and rc.deleted_at is null
           and (p_record_ids is null or rc.id = any (p_record_ids))
     cross join lateral (
       select rr.data from public.record_row as rr
        where rr.project_id = p_project_id and rr.record_id = rc.id and rr.field = pl.field
          and rr.deleted_at is null
        union all
       select rl.through from public.record_link as rl
        where rl.project_id = p_project_id and rl.from_id = rc.id and rl.field = pl.field
          and rl.deleted_at is null) as o
     cross join lateral pg_catalog.jsonb_path_query(o.data, '$.** ? (@.type() == "string")') as x (value)
     where pl.is_deep and (x.value #>> '{}') = any (p_party_ids::pg_catalog.text[]))
$fn$;

revoke all on function app_parties_named(pg_catalog.uuid, pg_catalog.uuid[], pg_catalog.uuid[])
  from public;

-- 2. As in 0046, with the records asked above. "create or replace" keeps the owner and the privileges.
create or replace function app_parties_in_use(p_project_id pg_catalog.uuid,
                                              p_party_ids pg_catalog.uuid[])
returns pg_catalog.uuid[]
language sql stable
set search_path = ''
as $fn$
  select array(
    select x.id
      from pg_catalog.unnest(public.app_parties_named(p_project_id, p_party_ids, null)) as x (id)
    union
    select ra.party_id from public.record_assignment as ra
     where ra.project_id = p_project_id and ra.deleted_at is null and ra.party_id = any (p_party_ids)
    union
    select sp.party_id from public.step_point as sp
     where sp.project_id = p_project_id and sp.party_id = any (p_party_ids)
    union
    select pm.party_id from public.project_member as pm
     where pm.project_id = p_project_id and pm.party_id = any (p_party_ids)
    union
    select i.party_id from public.invitation as i
     where i.project_id = p_project_id and i.party_id = any (p_party_ids)
    union
    select im.party_id from public.import_mapping as im
     where im.project_id = p_project_id and im.deleted_at is null and im.party_id = any (p_party_ids))
$fn$;

-- 3. Opens the closed parties that records name which this transaction has brought back, or given an old value
-- again. It runs inside the scope of a route that writes records, after the records and their history are
-- written, and takes no session, as the two functions of 0046 do (QK018 without a scope).
-- No right to manage companies is asked: whoever brings a record back brings its company back with it, and no
-- other one. So nothing is taken on trust: of the ids that are sent only those count that are live and that
-- this operation, by this person and in this very transaction, has brought back or, undoing, has changed.
-- The order is that of whoever writes a record for a party: the record first, then the party is held, and
-- whether it is closed is read after that. Who closes it has it locked and reads the records afterwards: so
-- either they see the record, or the party is seen closed here. 55P03 when it is just being closed.
-- Opened so it is nobody's upload any more: a person did it. The limit of 200 is for new ones and not asked.
create function app_parties_reopen(p_operation_id pg_catalog.uuid, p_record_ids pg_catalog.uuid[],
                                   p_user_id pg_catalog.uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_project pg_catalog.uuid :=
    nullif(pg_catalog.current_setting('app.project_id', true), '')::pg_catalog.uuid;
  v_account pg_catalog.uuid :=
    nullif(pg_catalog.current_setting('app.account_id', true), '')::pg_catalog.uuid;
  v_kind pg_catalog.text;
  v_ids pg_catalog.uuid[];
  v_records pg_catalog.uuid[];
  v_party pg_catalog.record;
begin
  if p_record_ids is null then
    raise exception 'app: invalid argument p_record_ids' using errcode = 'QK010';
  end if;
  if v_project is null or v_account is null then
    raise exception 'app: no project scope' using errcode = 'QK018';
  end if;
  select o.kind into v_kind from public.operation as o
   where o.id = p_operation_id and o.project_id = v_project and o.account_id = v_account
     and o.actor_id = p_user_id;
  if not found then
    raise exception 'app: invalid argument p_operation_id' using errcode = 'QK010';
  end if;

  -- Only what an upload opened is ever closed; most projects have none, and then nothing more is read.
  v_ids := array(select pt.id from public.party as pt
                  where pt.project_id = v_project
                    and (pt.import_run_id is not null or pt.closed_at is not null));
  if pg_catalog.cardinality(v_ids) = 0 then
    return;
  end if;

  v_records := array(
    select rc.id from public.record as rc
     where rc.id = any (p_record_ids) and rc.project_id = v_project and rc.deleted_at is null
       -- Read once: asked for each record, the changes of an operation on 10,000 records took 20 seconds.
       and rc.id = any (array(
             select c.record_id from public.record_change as c
              where c.operation_id = p_operation_id and c.project_id = v_project
                and c.created_at = pg_catalog.now()
                and (v_kind = 'revert' or (c.path = '@deleted' and c.new_value = 'false')))));
  -- Planned for these records: a plan for any would read all of the project.
  set local plan_cache_mode = force_custom_plan;
  v_ids := public.app_parties_named(v_project, v_ids, v_records);
  set local plan_cache_mode to default;
  if pg_catalog.cardinality(v_ids) = 0 then
    return;
  end if;
  perform 1 from public.party as pt where pt.id = any (v_ids) order by pt.id for key share nowait;
  for v_party in
    select pt.id, pt.name, pt.kind from public.party as pt
     where pt.id = any (v_ids) and pt.closed_at is not null order by pt.id for no key update nowait
  loop
    update public.party as pt set closed_at = null, import_run_id = null where pt.id = v_party.id;
    perform public.app_people_log(v_project, p_user_id, 'party:' || v_party.id, 'party_reopened',
      pg_catalog.jsonb_build_object('name', v_party.name, 'kind', v_party.kind),
      pg_catalog.jsonb_build_object('name', v_party.name, 'kind', v_party.kind), null);
  end loop;
end
$fn$;

revoke all on function app_parties_reopen(pg_catalog.uuid, pg_catalog.uuid[], pg_catalog.uuid)
  from public;
grant execute on function app_parties_reopen(pg_catalog.uuid, pg_catalog.uuid[], pg_catalog.uuid)
  to qualitek_app_access;
