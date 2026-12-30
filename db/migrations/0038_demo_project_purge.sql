-- The rows of a deleted demo project are removed for good (decision 0026 §4.1, part S-4c). Nothing else
-- in Qualitek deletes a row (CLAUDE.md, rule 4), and this must never reach an ordinary project.
--
-- That is not left to the function that deletes. The database refuses every delete of a row whose
-- project is not being purged (part 2), whoever asks, and purging can start in a deleted demo project
-- only (part 1): a mark that is written with the row and never changes (0037). The application role
-- still has no DELETE. It may run app_project_purge_step(), which takes no argument and finds its
-- project itself.
--
-- Order: this migration first, then the server. It creates eleven indexes and a trigger on every project
-- table: it waits for open writes and holds up new ones while it runs.

-- 1. When the removal began: only in a deleted demo project, once, and at that very moment.
alter table project
  add column purge_started_at timestamptz,
  add constraint project_purge_check
    check (purge_started_at is null or (deleted_at is not null and demo_sample is not null));

create function project_purge_rules() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if tg_op = 'INSERT' then
    if new.purge_started_at is not null then
      raise exception 'project %: a new project is not being purged', new.id using errcode = 'QK022';
    end if;
    return new;
  end if;
  if new.purge_started_at is distinct from old.purge_started_at
     and (old.purge_started_at is not null or old.deleted_at is null
          or new.purge_started_at <> pg_catalog.now()) then
    raise exception 'project %: purge_started_at is written once, as now(), after the deletion', old.id
      using errcode = 'QK022';
  end if;
  if old.demo_sample is not null and old.deleted_at is not null
     and (new.deleted_at is distinct from old.deleted_at
          or new.deleted_by is distinct from old.deleted_by) then
    raise exception 'project %: the deletion of a demo project does not change', old.id
      using errcode = 'QK022';
  end if;
  return new;
end
$fn$;

revoke all on function project_purge_rules() from public;

create trigger project_purge_rules
  before insert or update on project
  for each row execute function project_purge_rules();
alter table project enable always trigger project_purge_rules;

-- 2. The guard of every table with rows of a project: a statement that deletes a row of a project that
-- is not being purged, or of a project that is not there, is refused as a whole. What it asks is a row
-- of the database, not a setting of the session, which anybody could write.
create function project_rows_delete_guard() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if exists (select 1 from (select distinct o.project_id from old_rows as o) as d
               left join public.project as p on p.id = d.project_id
              where p.purge_started_at is null) then
    raise exception '% is append-only: a row is deleted only while its whole project is purged',
      tg_table_name using errcode = 'QK001';
  end if;
  return null;
end
$fn$;

create function project_delete_guard() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if exists (select 1 from old_rows as o where o.purge_started_at is null) then
    raise exception 'project is append-only: a row is deleted only while the project is purged'
      using errcode = 'QK001';
  end if;
  return null;
end
$fn$;

create function project_rows_truncate_guard() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  raise exception '% is append-only: TRUNCATE is not allowed', tg_table_name using errcode = 'QK001';
end
$fn$;

revoke all on function project_rows_delete_guard() from public;
revoke all on function project_delete_guard() from public;
revoke all on function project_rows_truncate_guard() from public;

-- 0001, and the guard at the end: a project table of a later migration gets it with its isolation.
create or replace function qualitek_project_isolation(
  target regclass,
  immutable_columns text[] default '{}',
  append_only boolean default false
) returns void
language plpgsql
set search_path = pg_catalog, public
as $fn$
begin
  if append_only and cardinality(immutable_columns) > 0 then
    raise exception 'qualitek_project_isolation(%): append_only takes no column list', target;
  end if;
  execute format('alter table %s enable row level security', target);
  execute format('alter table %s force row level security', target);
  execute format(
    'create policy project_isolation on %s
       using (project_id = nullif(current_setting(''app.project_id'', true), '''')::uuid
          and account_id = nullif(current_setting(''app.account_id'', true), '''')::uuid)
       with check (project_id = nullif(current_setting(''app.project_id'', true), '''')::uuid
          and account_id = nullif(current_setting(''app.account_id'', true), '''')::uuid)',
    target);
  execute format('grant select, insert on %s to qualitek_app_access', target);
  if not append_only then
    perform qualitek_grant_app_update(target, immutable_columns);
  end if;
  execute format(
    'create trigger project_rows_delete_guard after delete on %s
       referencing old table as old_rows
       for each statement execute function public.project_rows_delete_guard()', target);
  execute format('alter table %s enable always trigger project_rows_delete_guard', target);
  execute format(
    'create trigger project_rows_truncate_guard before truncate on %s
       for each statement execute function public.project_rows_truncate_guard()', target);
  execute format('alter table %s enable always trigger project_rows_truncate_guard', target);
end
$fn$;

-- The project tables that are here already: those the function above has isolated.
do $guard$
declare
  v_table regclass;
begin
  for v_table in select polrelid::regclass from pg_policy where polname = 'project_isolation' loop
    execute format(
      'create trigger project_rows_delete_guard after delete on %s
         referencing old table as old_rows
         for each statement execute function public.project_rows_delete_guard()', v_table);
    execute format('alter table %s enable always trigger project_rows_delete_guard', v_table);
    execute format(
      'create trigger project_rows_truncate_guard before truncate on %s
         for each statement execute function public.project_rows_truncate_guard()', v_table);
    execute format('alter table %s enable always trigger project_rows_truncate_guard', v_table);
  end loop;
end
$guard$;

create trigger project_delete_guard after delete on project
  referencing old table as old_rows
  for each statement execute function project_delete_guard();
alter table project enable always trigger project_delete_guard;
create trigger project_rows_truncate_guard before truncate on project
  for each statement execute function project_rows_truncate_guard();
alter table project enable always trigger project_rows_truncate_guard;

-- 3. History (0006). A change is still never updated and the table never truncated; only the refusal
-- to delete is the guard's from here on, with the same code.
drop trigger record_change_no_update_delete on record_change;
create trigger record_change_no_update
  before update on record_change
  for each row execute function record_change_append_only();
alter table record_change enable always trigger record_change_no_update;

-- 4. Without these every deleted row makes PostgreSQL read whole tables, of all companies, to see that
-- nothing points at it. (project_id, <column>) finds the rows of the project as well. Each index
-- answers the whole question of a foreign key: beside one that starts with the project, an older one
-- with the column alone looks no better while the table has no statistics, and every deleted row then
-- reads all rows of the project, deleted ones too.
create index record_link_project_from on record_link (project_id, from_id);
create index record_link_project_to on record_link (project_id, to_id);
create index record_row_project_record on record_row (project_id, record_id);
create index record_key_history_project_record on record_key_history (project_id, record_id);
create index record_key_history_project_operation on record_key_history (project_id, operation_id);
create index state_history_project_record on state_history (project_id, record_id);
create index step_instance_project_record on step_instance (project_id, record_id);
create index step_instance_project_operation on step_instance (project_id, operation_id);
create index record_project_parent on record (project_id, parent_id) where parent_id is not null;
create index step_point_project_step on step_point (project_id, step_instance_id);
-- Whether a record is given to a party is asked of its live rows (0024). Where a record has one row the
-- new index looks as good for that, and PostgreSQL takes the one that was created last: so the old one
-- is created again, as it was.
create index record_assignment_record on record_assignment (record_id);
drop index record_assignment_live;
create unique index record_assignment_live on record_assignment (record_id, party_id)
  where deleted_at is null;
-- record_change needs no index: record_change_record_seq answers for a link and for a record,
-- record_change_operation for an operation, and the step finds the changes through the operations. Only
-- the deletion of the project row itself reads the whole table, of all companies: 0.3 s for 3 million
-- changes, so the 5 s a statement may take are reached at some 50 million (decision 0026 §4.1). The
-- far shorter record_assignment is read as a whole there too, and once for each party.

-- 5. One step, in one transaction: at most c_rows rows of the first table that still has any, or in the
-- end the project itself. It keeps no note of how far it came. Every call looks from the top, so an
-- interrupted removal goes on, and a row written in between, by taking a person out of the company
-- account, is found too.
--
--   more     rows were removed and the project is still there
--   purged   that was the last of it
--   idle     no deleted demo project, or every one is in somebody else's hands
--
-- project_id is the project it worked on; late counts the deleted demo projects still here 30 minutes
-- after their deletion: the application role can see neither. An error undoes the step.
-- A new project table gets its place below, before the tables it points at.
create function app_project_purge_step()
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

revoke all on function app_project_purge_step() from public;
grant execute on function app_project_purge_step() to qualitek_app_access;
