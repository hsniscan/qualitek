-- A value that waits for the yes of the main company (decision 0034 §7): what somebody may not write by themselves,
-- beside the record and not in it. It changes no record, so it makes no record_change; its yes is a write of its own.

-- 1. `path` names one place of the record as the columns of an upload do: 'sealed_on', or 'item.field' in a group.
-- before: what stood there, empty: nothing; value: what is wanted, empty: that the place be emptied.
--   run_id               the upload it came with; empty: it was written in the table
--   source_operation_id  the operation that wrote the rest of the same request, when there was a rest
--   party_id             whose work it was that day; empty: nobody's but the person's own
--   owner_party_id       whose the record was that day: it may have gone to another company since
--   record_seq           the last change of the record (record_change.seq) the asking knew of, what the same request
--                        wrote included; 0: none. What came after it can be told to whoever decides
--   operation_id         the operation that wrote it after the yes; empty too when it stood there already
--   decided_party_id     the company whoever closed it worked for that day; empty: for none
create table value_proposal (
  id                   uuid primary key default uuidv7(),
  account_id           uuid not null,
  project_id           uuid not null,
  run_id               uuid,
  source_operation_id  uuid,
  record_type          text not null,
  record_id            uuid not null,
  record_seq           bigint not null check (record_seq >= 0),
  path                 text not null,
  before               jsonb,
  value                jsonb,
  party_id             uuid,
  owner_party_id       uuid,
  status               text not null default 'open'
                       check (status in ('open', 'accepted', 'rejected', 'withdrawn')),
  operation_id         uuid,
  decided_by           uuid references app_user (id),
  decided_party_id     uuid,
  decided_at           timestamptz,
  decision_note        text,
  created_at           timestamptz not null default now(),
  created_by           uuid not null references app_user (id),
  unique (id, project_id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (run_id, project_id) references import_run (id, project_id),
  foreign key (source_operation_id, project_id) references operation (id, project_id),
  foreign key (record_id, project_id) references record (id, project_id),
  foreign key (party_id, project_id) references party (id, project_id),
  foreign key (owner_party_id, project_id) references party (id, project_id),
  foreign key (operation_id, project_id) references operation (id, project_id),
  foreign key (decided_party_id, project_id) references party (id, project_id),
  constraint value_proposal_path check (
    char_length(path) <= 200 and path collate "C" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$'),
  -- An empty value is written in one way only, as SQL null, as in record_change (0026).
  constraint value_proposal_values check (
    (before is null or before not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb))
    and (value is null or value not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb))
    and before is distinct from value),
  constraint value_proposal_decided check (
    (status = 'open') = (decided_at is null) and (decided_at is null) = (decided_by is null)
    and (decided_party_id is null or decided_at is not null)),
  constraint value_proposal_operation check (operation_id is null or status = 'accepted'),
  constraint value_proposal_note check (
    decision_note is null or (status = 'rejected' and char_length(decision_note) between 1 and 500))
);
select qualitek_project_isolation('value_proposal', array[
  'run_id', 'source_operation_id', 'record_type', 'record_id', 'record_seq', 'path', 'before', 'value',
  'party_id', 'owner_party_id']);

-- 2. One side waits for one answer at a place. Whoever works for no company is a side alone: two engineers of the main
-- company do not take each other's away.
create unique index value_proposal_open_once
  on value_proposal (record_id, path, (coalesce(party_id, created_by))) where status = 'open';
-- The open ones of a type, for the list and its number.
create index value_proposal_open on value_proposal (project_id, record_type, record_id) where status = 'open';
-- Every foreign key is asked with the closed ones too when a demo project is removed (0038).
create index value_proposal_record on value_proposal (project_id, record_id);
create index value_proposal_run on value_proposal (project_id, run_id);
create index value_proposal_source on value_proposal (project_id, source_operation_id);
create index value_proposal_operation on value_proposal (project_id, operation_id);
create index value_proposal_party on value_proposal (project_id, party_id);
create index value_proposal_owner on value_proposal (project_id, owner_party_id);
create index value_proposal_decided_party on value_proposal (project_id, decided_party_id);

-- 3. It is opened open and closed once: after that the row stays as it is, for the owner of the table too.
create function value_proposal_begins_open() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.status <> 'open' then
    raise exception 'value_proposal %: a proposal is opened before it is decided', new.id
      using errcode = 'QK002';
  end if;
  return new;
end
$fn$;
revoke all on function value_proposal_begins_open() from public;
create trigger value_proposal_begins_open
  before insert on value_proposal
  for each row execute function value_proposal_begins_open();
create trigger value_proposal_frozen_when_decided
  before update on value_proposal
  for each row execute function qualitek_frozen_once_set('decided_at');
alter table value_proposal enable always trigger value_proposal_begins_open;
alter table value_proposal enable always trigger value_proposal_frozen_when_decided;

-- 4. As in 0046: the kind of a company that proposals name is not changed.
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
                      where ir.project_id = p_project_id and ir.actor_party_id = p_party_id)
          or exists (select 1 from public.value_proposal as vp
                      where vp.project_id = p_project_id
                        and (vp.party_id = p_party_id or vp.owner_party_id = p_party_id
                             or vp.decided_party_id = p_party_id)))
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

-- 5. The removal of a deleted demo project, as in 0046, with the table above.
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

  -- It points at records, uploads, operations and companies, and nothing at it.
  v_ids := array(
    select t.id from public.value_proposal as t where t.project_id = v_id limit c_rows);
  if pg_catalog.cardinality(v_ids) > 0 then
    set local plan_cache_mode = force_generic_plan;
    delete from public.value_proposal as d where d.id = any (v_ids);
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
