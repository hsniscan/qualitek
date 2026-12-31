-- The upload of a file (decision 0034 §2, §6): what was asked for, each part that was written, and how
-- the columns of a file were mapped. The records themselves are written as by any other write: one
-- operation of the kind 'import', gone on with part after part.

-- 1. How the columns of a file are read. Beside the project and not in its definition: to correct one
-- would make a new version and stop every upload that is under way. party_id: whose it is; empty: of
-- whoever may import records of every company. The server counts the document more closely; here is
-- only what no way into the table may pass.
create table import_mapping (
  id           uuid primary key default uuidv7(),
  account_id   uuid not null,
  project_id   uuid not null,
  record_type  text not null,
  party_id     uuid,
  name         text not null,
  sheet_name   text,
  header_hash  text not null,
  document     jsonb not null,
  version      int not null default 1,
  used_at      timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  created_by   uuid not null references app_user (id),
  deleted_at   timestamptz,
  deleted_by   uuid references app_user (id),
  unique (id, project_id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (party_id, project_id) references party (id, project_id),
  constraint import_mapping_document check (
    jsonb_typeof(document) = 'object' and octet_length(document::text) <= 512 * 1024),
  constraint import_mapping_deleted_pair check ((deleted_at is null) = (deleted_by is null))
);
select qualitek_project_isolation('import_mapping', array['record_type', 'party_id']);
create index import_mapping_project_type on import_mapping (project_id, record_type);
create index import_mapping_project_party on import_mapping (project_id, party_id);

-- 2. One upload. operation_id is empty until the first part that writes a record; who, for which company
-- and by which version is said here from the start, and asked again with every part. The numbers are the
-- sums of its parts, written in the transaction of the part. Whether one was left half done is worked
-- out from chunk_at and kept nowhere.
create table import_run (
  id                    uuid primary key,
  account_id            uuid not null,
  project_id            uuid not null,
  operation_id          uuid,
  actor_party_id        uuid,
  definition_version_id uuid not null,
  record_type           text not null,
  import_id             text not null,
  mapping_id            uuid,
  file_name             text not null check (char_length(file_name) between 1 and 200),
  file_hash             text not null,
  file_rows             int not null check (file_rows >= 0),
  planned               int not null default 0 check (planned >= 0),
  opened                int not null default 0,
  changed               int not null default 0,
  refused               int not null default 0,
  texts                 int not null default 0,
  last_part             int not null default 0,
  status                text not null default 'writing'
                        check (status in ('writing', 'done', 'stopped', 'undoing', 'undone')),
  chunk_at              timestamptz not null default clock_timestamp(),
  finished_at           timestamptz,
  created_at            timestamptz not null default now(),
  created_by            uuid not null references app_user (id),
  unique (id, project_id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (operation_id, project_id) references operation (id, project_id),
  foreign key (actor_party_id, project_id) references party (id, project_id),
  foreign key (definition_version_id, project_id) references definition_version (id, project_id),
  foreign key (mapping_id, project_id) references import_mapping (id, project_id)
);
select qualitek_project_isolation('import_run', array[
  'actor_party_id', 'definition_version_id', 'record_type', 'import_id', 'mapping_id', 'file_name',
  'file_hash', 'file_rows']);
create unique index import_run_operation on import_run (project_id, operation_id);
create index import_run_project_mapping on import_run (project_id, mapping_id);
create index import_run_project_party on import_run (project_id, actor_party_id);
create index import_run_project_version on import_run (project_id, definition_version_id);

-- 3. One part, written in the transaction of its records: it is there as a whole or not at all. digest
-- is that of the request as it came; the same one again gets reply. first_seq and last_seq: the first
-- and the last of its changes (record_change.seq); empty when it wrote none. Between them there may be
-- changes of other operations. Only what its undoing says is written later.
create table import_chunk (
  id          uuid primary key default uuidv7(),
  account_id  uuid not null,
  project_id  uuid not null,
  run_id      uuid not null,
  part        int not null check (part >= 1),
  digest      text not null,
  reply       jsonb not null,
  record_ids  uuid[] not null,
  first_seq   int8,
  last_seq    int8,
  undone_at   timestamptz,
  undone_by   uuid references app_user (id),
  undo_reply  jsonb,
  created_at  timestamptz not null default now(),
  created_by  uuid not null references app_user (id),
  unique (run_id, part),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (run_id, project_id) references import_run (id, project_id),
  constraint import_chunk_seqs check ((first_seq is null) = (last_seq is null) and first_seq <= last_seq),
  constraint import_chunk_undone check (
    (undone_at is null) = (undone_by is null) and (undone_at is null) = (undo_reply is null))
);
select qualitek_project_isolation('import_chunk', array[
  'run_id', 'part', 'digest', 'reply', 'record_ids', 'first_seq', 'last_seq']);
create index import_chunk_project_run on import_chunk (project_id, run_id);
create index import_chunk_undone_by on import_chunk (undone_by) where undone_by is not null;

-- 4. An upload is undone part by part, in one operation as long as the same person does it; whoever goes
-- on with it opens the next one. Every other operation is undone once, with the part 0.
alter table operation
  add column revert_part int not null default 0,
  add constraint operation_revert_part check (
    revert_part = 0 or (revert_part > 0 and kind = 'revert'));
drop index operation_reverted_once;
create unique index operation_reverted_once on operation (reverts_operation_id, revert_part)
  where reverts_operation_id is not null;

-- 5. Numbers of the records in the bin: the comparison of a file asks for them (decision 0034 §3).
create index record_binned_key on record (project_id, type, key_match) where deleted_at is not null;

-- 6. The removal of a deleted demo project (0038), with the tables above. An upload points at its
-- operation and at its mapping, so it goes before both.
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

-- As in 0026, with the two new tables that point at a party: its kind stays once one of their rows does.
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
   where pt.id = p_party_id and pt.project_id = p_project_id;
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
