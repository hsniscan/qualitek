-- Companies an upload opens, and what becomes of them when it is undone (decision 0034 §4, "Firma"). A
-- party is never deleted (rule 4): one that nothing uses is closed. A closed one is offered nowhere and
-- nothing new is written for it; its name is still read in what there is, the history included. To add a
-- party of the same name opens it again, as the same row.

-- 1. import_run_id: the upload that opened it, or opened it again; empty: a person did, on the page of
-- the parties. Only what an upload opened is closed with it.
alter table party
  add column closed_at timestamptz,
  add column import_run_id uuid,
  add foreign key (import_run_id, project_id) references import_run (id, project_id);
create index party_project_import_run on party (project_id, import_run_id);

-- 2. Which of these parties are in use (decision 0034 §4): the live records of the party or of its
-- second one or of any other field that names it, work given, step points, members, invitations and mappings. Rows that are deleted do not
-- count. Members and invitations count whatever has become of them: the page of the people names their
-- party, and it lists no closed one. The records are read once for all the parties together.
create function app_parties_in_use(p_project_id pg_catalog.uuid, p_party_ids pg_catalog.uuid[])
returns pg_catalog.uuid[]
language sql stable
set search_path = ''
as $fn$
  select array(
    select x.id
      from public.record as rc
     cross join lateral (values (rc.party_id), (rc.second_party_id)) as x (id)
     where rc.project_id = p_project_id and rc.deleted_at is null and x.id = any (p_party_ids)
    union
    -- a field that is neither of the two is only in the document. Which fields may name a party the
    -- definition says, those that were taken away and may come back included; so each record is read once,
    -- however many the parties are. Inside a group or a table the names are looked for at any depth.
    -- Materialized: a project the statistics do not know yet would have its definition read with each record.
    select v.id::pg_catalog.uuid
      from (with places as materialized (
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
            select * from places) as pl
      join public.record as rc
        on rc.project_id = p_project_id and rc.type = pl.type and rc.deleted_at is null
           and rc.data operator(pg_catalog.?) pl.field
     cross join lateral (
       select rc.data ->> pl.field as id where not pl.is_deep
        union all
       select x.value #>> '{}'
         from pg_catalog.jsonb_path_query(rc.data -> pl.field, '$.** ? (@.type() == "string")') as x (value)
        where pl.is_deep) as v
     where v.id = any (p_party_ids::pg_catalog.text[])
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

revoke all on function app_parties_in_use(pg_catalog.uuid, pg_catalog.uuid[]) from public;

-- 3. Adding a party, from its page (p_run_id empty) or for an upload: as app_party_add in 0014, and one
-- of the same name that is closed is opened again ('reopened'), under its own id. It takes the kind that
-- is asked for: nothing that hangs on the kind uses a closed party. Only a record that was brought back
-- from the bin may; then the kind stays ('party_in_use'). For an upload that is the person's own and is
-- being written: 'not_found', 'not_resumable' otherwise. Asked again by the same upload, the party it
-- opened is 'replayed', whatever id is sent. Closed ones do not count for the limit.
create function app_party_open(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                               p_run_id pg_catalog.uuid, p_party_id pg_catalog.uuid,
                               p_name pg_catalog.text, p_kind pg_catalog.text)
returns table (outcome pg_catalog.text, party_id pg_catalog.uuid)
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text;
  v_at pg_catalog.record;
  v_party public.party%rowtype;
  v_status pg_catalog.text;
begin
  if p_party_id is null then
    raise exception 'app: invalid argument p_party_id' using errcode = 'QK010';
  end if;
  v_name := public.app_party_args(p_name, p_kind);
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome, null::pg_catalog.uuid;
    return;
  end if;

  if p_run_id is not null then
    select ir.status into v_status from public.import_run as ir
     where ir.id = p_run_id and ir.project_id = p_project_id and ir.created_by = v_at.user_id;
    if v_status is distinct from 'writing' then
      return query select case when v_status is null then 'not_found' else 'not_resumable' end,
        null::pg_catalog.uuid;
      return;
    end if;
  end if;

  select * into v_party from public.party as pt where pt.id = p_party_id;
  if found and not (v_party.closed_at is not null and v_party.project_id = p_project_id
                    and v_party.name = v_name) then
    if v_party.closed_at is null and v_party.project_id = p_project_id
       and v_party.created_by = v_at.user_id and v_party.name = v_name and v_party.kind = p_kind
       and v_party.import_run_id is not distinct from p_run_id then
      return query select 'replayed'::pg_catalog.text, p_party_id;
    else
      return query select 'conflict'::pg_catalog.text, null::pg_catalog.uuid;
    end if;
    return;
  end if;

  if v_at.project_status <> 'active' then
    return query select 'project_archived'::pg_catalog.text, null::pg_catalog.uuid;
    return;
  end if;
  if not v_at.has_definition then
    return query select 'setup_pending'::pg_catalog.text, null::pg_catalog.uuid;
    return;
  end if;
  select * into v_party from public.party as pt
   where pt.project_id = p_project_id and pt.name = v_name;
  if found and v_party.closed_at is null and v_party.import_run_id = p_run_id
     and v_party.kind = p_kind then
    return query select 'replayed'::pg_catalog.text, v_party.id;
    return;
  end if;
  if (select pg_catalog.count(*) from public.party as pt
       where pt.project_id = p_project_id and pt.closed_at is null) >= 200 then
    return query select 'limit_reached'::pg_catalog.text, null::pg_catalog.uuid;
    return;
  end if;

  if v_party.id is not null then
    if v_party.closed_at is null then
      return query select 'name_taken'::pg_catalog.text, null::pg_catalog.uuid;
      return;
    end if;
    if v_party.kind <> p_kind
       and pg_catalog.cardinality(
             public.app_parties_in_use(p_project_id, array[v_party.id])) > 0 then
      return query select 'party_in_use'::pg_catalog.text, null::pg_catalog.uuid;
      return;
    end if;
    update public.party as pt set closed_at = null, import_run_id = p_run_id, kind = p_kind
     where pt.id = v_party.id;
    perform public.app_people_log(p_project_id, v_at.user_id, 'party:' || v_party.id,
      'party_reopened', pg_catalog.jsonb_build_object('name', v_name, 'kind', v_party.kind),
      pg_catalog.jsonb_build_object('name', v_name, 'kind', p_kind), null);
    return query select 'reopened'::pg_catalog.text, v_party.id;
    return;
  end if;

  -- The same id in another project at the same moment (another lock) ends in the primary key.
  insert into public.party (id, account_id, project_id, key, name, kind, import_run_id, created_by)
  values (p_party_id, v_at.account_id, p_project_id,
          'p' || pg_catalog.replace(p_party_id::pg_catalog.text, '-', ''), v_name, p_kind, p_run_id,
          v_at.user_id)
  on conflict (id) do nothing;
  if not found then
    return query select 'conflict'::pg_catalog.text, null::pg_catalog.uuid;
    return;
  end if;
  perform public.app_people_log(p_project_id, v_at.user_id, 'party:' || p_party_id, 'party_added',
    null, pg_catalog.jsonb_build_object('name', v_name, 'kind', p_kind), null);

  return query select 'created'::pg_catalog.text, p_party_id;
end
$fn$;

revoke all on function app_party_open(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.uuid, pg_catalog.text, pg_catalog.text) from public;

-- "create or replace" keeps the owner and the privileges, here and below.
create or replace function app_party_add(p_token_hash pg_catalog.bytea,
                                         p_project_id pg_catalog.uuid,
                                         p_party_id pg_catalog.uuid, p_name pg_catalog.text,
                                         p_kind pg_catalog.text)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
begin
  return query
  select o.outcome from public.app_party_open(p_token_hash => p_token_hash,
    p_project_id => p_project_id, p_run_id => null, p_party_id => p_party_id, p_name => p_name,
    p_kind => p_kind) as o;
end
$fn$;

create function app_import_party_open(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                      p_run_id pg_catalog.uuid, p_party_id pg_catalog.uuid,
                                      p_name pg_catalog.text, p_kind pg_catalog.text)
returns table (outcome pg_catalog.text, party_id pg_catalog.uuid)
language plpgsql volatile security definer
set search_path = ''
as $fn$
begin
  if p_run_id is null then
    raise exception 'app: invalid argument p_run_id' using errcode = 'QK010';
  end if;
  return query
  select o.outcome, o.party_id from public.app_party_open(p_token_hash => p_token_hash,
    p_project_id => p_project_id, p_run_id => p_run_id, p_party_id => p_party_id,
    p_name => p_name, p_kind => p_kind) as o;
end
$fn$;

revoke all on function app_import_party_open(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.uuid, pg_catalog.text, pg_catalog.text) from public;
grant execute on function app_import_party_open(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.uuid, pg_catalog.text, pg_catalog.text) to qualitek_app_access;

-- 4. The two functions below run inside the scope of a route that writes records. Like
-- app_project_person_names (0026) they take no session, because such a route has none to give, and trust
-- the settings of the scope (QK018 without one). They do not begin with app_people_lock: the scope holds
-- the project shared, and to ask for it alone from there could wait for ever.

-- Holds these parties of the project until the transaction ends: none of them is closed meanwhile.
-- Whether one is closed already is read afterwards, in a statement of its own. 55P03 when one is just
-- being closed.
create function app_parties_hold(p_party_ids pg_catalog.uuid[])
returns void
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_project pg_catalog.uuid :=
    nullif(pg_catalog.current_setting('app.project_id', true), '')::pg_catalog.uuid;
  v_account pg_catalog.uuid :=
    nullif(pg_catalog.current_setting('app.account_id', true), '')::pg_catalog.uuid;
begin
  if p_party_ids is null then
    raise exception 'app: invalid argument p_party_ids' using errcode = 'QK010';
  end if;
  if v_project is null or v_account is null then
    raise exception 'app: no project scope' using errcode = 'QK018';
  end if;
  perform 1 from public.party as pt
   where pt.id = any (p_party_ids) and pt.project_id = v_project and pt.account_id = v_account
   order by pt.id for key share nowait;
end
$fn$;

revoke all on function app_parties_hold(pg_catalog.uuid[]) from public;
grant execute on function app_parties_hold(pg_catalog.uuid[]) to qualitek_app_access;

-- Closes what an undone upload opened and nothing uses, in the transaction that ends the undoing. A
-- person without a level among the people (app_people_level) closes none; the answer is how many stay
-- open for that reason alone. Locked first and asked afterwards: who writes a record of a party holds it
-- (above), so either the record is seen here or the party is seen closed there. 55P03 when somebody does.
create function app_import_parties_close(p_run_id pg_catalog.uuid, p_user_id pg_catalog.uuid)
returns pg_catalog.int4
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_project pg_catalog.uuid :=
    nullif(pg_catalog.current_setting('app.project_id', true), '')::pg_catalog.uuid;
  v_account pg_catalog.uuid :=
    nullif(pg_catalog.current_setting('app.account_id', true), '')::pg_catalog.uuid;
  v_may pg_catalog.bool;
  v_ids pg_catalog.uuid[];
  v_used pg_catalog.uuid[];
  v_party pg_catalog.record;
begin
  if v_project is null or v_account is null then
    raise exception 'app: no project scope' using errcode = 'QK018';
  end if;
  if not exists (select 1 from public.import_run as ir
                  where ir.id = p_run_id and ir.project_id = v_project
                    and ir.account_id = v_account and ir.status = 'undone') then
    raise exception 'app: invalid argument p_run_id' using errcode = 'QK010';
  end if;
  v_ids := array(select pt.id from public.party as pt
                  where pt.project_id = v_project and pt.import_run_id = p_run_id
                    and pt.closed_at is null);
  if pg_catalog.cardinality(v_ids) = 0 then
    return 0;
  end if;

  v_may := public.app_people_level(p_user => p_user_id, p_project_id => v_project) is not null;
  if v_may then
    perform 1 from public.party as pt where pt.id = any (v_ids) order by pt.id for update nowait;
  end if;
  v_used := public.app_parties_in_use(v_project, v_ids);
  if not v_may then
    return (select pg_catalog.count(*) from pg_catalog.unnest(v_ids) as x (id)
             where x.id <> all (v_used));
  end if;
  for v_party in
    update public.party as pt set closed_at = pg_catalog.now()
     where pt.id = any (v_ids) and pt.id <> all (v_used) and pt.closed_at is null
    returning pt.id, pt.name, pt.kind
  loop
    perform public.app_people_log(v_project, p_user_id, 'party:' || v_party.id, 'party_closed',
      pg_catalog.jsonb_build_object('name', v_party.name, 'kind', v_party.kind), null, null);
  end loop;
  return 0;
end
$fn$;

revoke all on function app_import_parties_close(pg_catalog.uuid, pg_catalog.uuid) from public;
grant execute on function app_import_parties_close(pg_catalog.uuid, pg_catalog.uuid)
  to qualitek_app_access;

-- 5. As in 0017: a closed party is one that is not there ('party_unknown'), for whoever is invited, made
-- a member or given a role.
create or replace function app_role_check(p_project_id pg_catalog.uuid,
                                          p_role_keys pg_catalog.text[],
                                          p_party_id pg_catalog.uuid, p_level pg_catalog.text,
                                          p_party_required pg_catalog.bool)
returns table (outcome pg_catalog.text, role_keys pg_catalog.text[])
language plpgsql stable
set search_path = ''
as $fn$
declare
  c_any constant pg_catalog.jsonb := '"any"';
  v_roles pg_catalog.jsonb := public.app_definition_roles(p_project_id);
  v_keys pg_catalog.text[];
  v_kinds pg_catalog.jsonb[];
  v_kind pg_catalog.text;
  v_problem pg_catalog.text;
begin
  -- Repeated and null keys make fewer different keys than there are elements.
  select pg_catalog.array_agg(k.key order by k.key collate pg_catalog."C") into v_keys
    from pg_catalog.unnest(p_role_keys) as k(key);
  if v_keys is null
     or pg_catalog.cardinality(v_keys) > 10
     or (select pg_catalog.count(distinct k.key) from pg_catalog.unnest(v_keys) as k(key))
        <> pg_catalog.cardinality(v_keys)
     or not v_roles ?& v_keys then
    return query select 'role_unknown'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  if p_level is distinct from 'owner'
     and (p_level is distinct from 'manager'
          or exists (select 1 from pg_catalog.unnest(v_keys) as k(key)
                      where public.app_role_is_restricted(v_roles -> k.key))) then
    return query select 'role_not_allowed'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  -- The kinds of party the roles are meant for; a role without the field is for any.
  select pg_catalog.array_agg(distinct v_roles -> k.key -> 'party_kind') into v_kinds
    from pg_catalog.unnest(v_keys) as k(key)
   where coalesce(v_roles -> k.key -> 'party_kind', c_any) <> c_any;

  if p_party_id is null then
    v_problem := case
      when p_party_required is not false
           or exists (select 1 from pg_catalog.unnest(v_keys) as k(key)
                       where public.app_role_needs_party(v_roles -> k.key)) then 'party_required'
    end;
  else
    select pt.kind into v_kind
      from public.party as pt
     where pt.id = p_party_id and pt.project_id = p_project_id and pt.closed_at is null;
    v_problem := case
      when not found then 'party_unknown'
      when not v_kinds <@ array[pg_catalog.to_jsonb(v_kind)] then 'party_mismatch'
    end;
  end if;
  if v_problem is not null then
    return query select v_problem, null::pg_catalog.text[];
    return;
  end if;

  return query select 'ok'::pg_catalog.text, v_keys;
end
$fn$;

-- 6. As in 0044: a closed party is on no list and is not changed ('not_found').
create or replace function app_party_update(p_token_hash pg_catalog.bytea,
                                            p_project_id pg_catalog.uuid,
                                            p_party_id pg_catalog.uuid, p_name pg_catalog.text,
                                            p_kind pg_catalog.text)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text;
  v_at pg_catalog.record;
  v_old public.party%rowtype;
begin
  if p_party_id is null then
    raise exception 'app: invalid argument p_party_id' using errcode = 'QK010';
  end if;
  v_name := public.app_party_args(p_name, p_kind);
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;

  select * into v_old from public.party as pt
   where pt.id = p_party_id and pt.project_id = p_project_id and pt.closed_at is null;
  if not found then
    return query select 'not_found'::pg_catalog.text;
    return;
  end if;
  if v_at.project_status <> 'active' then
    return query select 'project_archived'::pg_catalog.text;
    return;
  end if;
  if v_old.name = v_name and v_old.kind = p_kind then
    return query select 'updated'::pg_catalog.text;
    return;
  end if;

  if v_old.kind <> p_kind
     and (exists (select 1 from public.project_member as pm
                   where pm.project_id = p_project_id and pm.party_id = p_party_id)
          or exists (select 1 from public.invitation as i
                      where i.project_id = p_project_id and i.party_id = p_party_id)
          or exists (select 1 from public.record as rc
                      where rc.project_id = p_project_id
                        and (rc.party_id = p_party_id or rc.second_party_id = p_party_id
                             or rc.created_party_id = p_party_id))
          or exists (select 1 from public.step_instance as si
                      where si.project_id = p_project_id and si.decided_party_id = p_party_id)
          or exists (select 1 from public.step_point as sp
                      where sp.project_id = p_project_id and sp.party_id = p_party_id)
          or exists (select 1 from public.state_history as sh
                      where sh.project_id = p_project_id and sh.held_by_party_id = p_party_id)
          or exists (select 1 from public.record_assignment as ra
                      where ra.project_id = p_project_id and ra.party_id = p_party_id)
          or exists (select 1 from public.operation as o
                      where o.project_id = p_project_id and o.actor_party_id = p_party_id)
          or exists (select 1 from public.import_mapping as im
                      where im.project_id = p_project_id and im.party_id = p_party_id)
          or exists (select 1 from public.import_run as ir
                      where ir.project_id = p_project_id and ir.actor_party_id = p_party_id))
  then
    return query select 'party_in_use'::pg_catalog.text;
    return;
  end if;
  if exists (select 1 from public.party as pt
              where pt.project_id = p_project_id and pt.name = v_name and pt.id <> p_party_id) then
    return query select 'name_taken'::pg_catalog.text;
    return;
  end if;

  update public.party as pt set name = v_name, kind = p_kind
   where pt.id = p_party_id and pt.project_id = p_project_id;
  perform public.app_people_log(p_project_id, v_at.user_id, 'party:' || p_party_id, 'party_changed',
    pg_catalog.jsonb_build_object('name', v_old.name, 'kind', v_old.kind),
    pg_catalog.jsonb_build_object('name', v_name, 'kind', p_kind), null);

  return query select 'updated'::pg_catalog.text;
end
$fn$;

-- 7. The removal of a deleted demo project, as in 0044, with the way out of the ring party -> import_run
-- -> operation -> party.
create or replace function app_project_purge_step()
returns table (outcome pg_catalog.text, project_id pg_catalog.uuid, late pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  c_rows constant pg_catalog.int4 := 2500;
  v_try pg_catalog.uuid;
  v_id pg_catalog.uuid;
  v_all pg_catalog.bool;
  v_ids pg_catalog.uuid[];
begin
  -- How PostgreSQL finds the rows, for the questions of the foreign keys too. With a wrong plan every
  -- deleted row reads all rows of the project, and the step runs into the statement timeout:
  --   A connection keeps the plans it once made. One made while a table was nearly empty stays until
  --   something analyzes the table: 32 s for 5,000 operations. So every step plans anew.
  --   The statistics do not know a new project and take it for empty. To find its rows that is right:
  --   any index that starts with the project will do. For the foreign keys it is not, they need the
  --   index with their column; so the rows are found first, and deleted with a plan for any project.
  -- The settings end with the transaction.
  discard plans;
  set local enable_seqscan = off;
  set local plan_cache_mode = force_custom_plan;

  -- At random: one project that always fails does not stand in front of the others. The project's turn
  -- (0023) is tried and not waited for, its row skipped when held: two servers never share one.
  for v_try in select p.id from public.project as p
                where p.demo_sample is not null and p.deleted_at is not null
                order by pg_catalog.random() loop
    continue when not pg_catalog.pg_try_advisory_xact_lock(public.app_project_lock_key(v_try));
    select p.id into v_id from public.project as p
     where p.id = v_try and p.demo_sample is not null and p.deleted_at is not null
       for update skip locked;
    exit when v_id is not null;
  end loop;
  late := (select pg_catalog.count(*) from public.project as p
            where p.demo_sample is not null
              and p.deleted_at < pg_catalog.now() - interval '30 minutes');
  if v_id is null then
    outcome := 'idle';
    return next;
    return;
  end if;

  outcome := 'more';
  project_id := v_id;
  update public.project as p set purge_started_at = pg_catalog.now()
   where p.id = v_id and p.purge_started_at is null;

  -- What points at a row goes before it. In a table that points at itself, the rows nothing points at
  -- go first; v_all: what is left fits in one statement, which may take both ends together.

  -- Through its operations: a change is always of the project its operation is of (0006). One
  -- operation after the other; the limit inside keeps PostgreSQL from joining the two in another way.
  v_ids := array(
    select t.id from public.operation as o
     cross join lateral (select c.id from public.record_change as c
                          where c.operation_id = o.id limit c_rows) as t
     where o.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.record_change as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.step_point as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.step_point as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.state_history as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.state_history as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_all := (select pg_catalog.count(*) from (
              select 1 from public.step_instance as t where t.project_id = v_id limit c_rows + 1) as few) <= c_rows;
  v_ids := array(
    select t.id from public.step_instance as t
     where t.project_id = v_id
       and (v_all or not exists (select 1 from public.step_instance as c
                                  where c.project_id = v_id and c.revokes_step_instance_id = t.id))
     limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.step_instance as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  -- Through its records, in the same way.
  v_ids := array(
    select t.id from public.record as r
     cross join lateral (select a.id from public.record_assignment as a
                          where a.record_id = r.id limit c_rows) as t
     where r.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.record_assignment as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.record_row as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.record_row as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.record_key_history as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.record_key_history as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.record_link as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.record_link as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_all := (select pg_catalog.count(*) from (
              select 1 from public.record as t where t.project_id = v_id limit c_rows + 1) as few) <= c_rows;
  v_ids := array(
    select t.id from public.record as t
     where t.project_id = v_id
       and (v_all or not exists (select 1 from public.record as c
                                  where c.project_id = v_id and c.parent_id = t.id))
     limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.record as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.import_chunk as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.import_chunk as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.import_run as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    -- An upload points at its operation, that at a company, and the company at the upload that opened it:
    -- this last one is let go of here.
    update public.party as p set import_run_id = null
     where p.project_id = v_id and p.import_run_id = any (v_ids);
    delete from public.import_run as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.import_mapping as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.import_mapping as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_all := (select pg_catalog.count(*) from (
              select 1 from public.operation as t where t.project_id = v_id limit c_rows + 1) as few) <= c_rows;
  v_ids := array(
    select t.id from public.operation as t
     where t.project_id = v_id
       and (v_all or not exists (select 1 from public.operation as c
                                  where c.project_id = v_id and c.reverts_operation_id = t.id))
     limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.operation as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.sequence_counter as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.sequence_counter as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.view_preference as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.view_preference as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.invitation as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.invitation as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.project_member as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.project_member as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_ids := array(
    select t.id from public.party as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.party as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  -- The project points at one of its own versions.
  update public.project as p set current_definition_id = null
   where p.id = v_id and p.current_definition_id is not null;

  v_all := (select pg_catalog.count(*) from (
              select 1 from public.definition_patch as t where t.project_id = v_id limit c_rows + 1) as few) <= c_rows;
  v_ids := array(
    select t.id from public.definition_patch as t
     where t.project_id = v_id
       and (v_all or not exists (select 1 from public.definition_patch as c
                                  where c.project_id = v_id and c.reverts_patch_id = t.id))
     limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.definition_patch as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  v_all := (select pg_catalog.count(*) from (
              select 1 from public.definition_version as t where t.project_id = v_id limit c_rows + 1) as few) <= c_rows;
  v_ids := array(
    select t.id from public.definition_version as t
     where t.project_id = v_id
       and (v_all or not exists (select 1 from public.definition_version as c
                                  where c.project_id = v_id and c.parent_id = t.id))
     limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.definition_version as d where d.id = any (v_ids);
    return next;
    return;
  end if;

  delete from public.project as p where p.id = v_id;
  outcome := 'purged';
  late := (select pg_catalog.count(*) from public.project as p
            where p.demo_sample is not null
              and p.deleted_at < pg_catalog.now() - interval '30 minutes');
  return next;
end
$fn$;
