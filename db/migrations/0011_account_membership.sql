-- Account membership: a member can be ended without deleting the row and an account always keeps one
-- active owner (decision 0013 §8, §9, §10; İş 3d-1). How owners add and remove owners is in 0012;
-- until it runs nothing writes active = false.
--
-- An ended membership (active = false) answers everywhere like no membership at all. Eight
-- functions of 0008, 0009 and 0010 read account_member; section 4 repeats each with its newest
-- text and one more condition, so none of them counts an inactive row. Their signatures, owners
-- and privileges stay as they are ("create or replace"); what they answer and why is described
-- where they were first written. Every new function reading account_member must ask for active
-- too: db/tests/membership-inactive.test.ts takes its list from the allowlist and fails until a
-- new function is in it.
--
-- The functions follow the rules at the top of 0008: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, invalid arguments raise QK010 naming the
-- argument, writers raise QK012 outside READ COMMITTED. They run as the owner, who bypasses row
-- level security, so every query filters by the account and by the user found from the session
-- token hash. p_user_id is the person acted on, never the person acting.

-- 1. Columns.

-- ended_at and ended_by say when and by whom an inactive membership was ended; adding the person
-- again empties both. What happened before that is in account_member_event. The application has no
-- UPDATE on this table (0008) and gets none here.
alter table account_member
  add column active boolean not null default true,
  add column ended_at timestamptz,
  add column ended_by uuid references app_user (id),
  add constraint account_member_active_ended check (active = (ended_at is null)),
  add constraint account_member_ended_pair check ((ended_at is null) = (ended_by is null));

-- When the current membership began: written with the row and again each time an inactive row
-- becomes active. created_at never changes and would show the first time for a person who came
-- back. Existing rows take created_at. Readable, not updatable by the application.
alter table project_member add column activated_at timestamptz;
update project_member set activated_at = created_at;
alter table project_member
  alter column activated_at set default now(),
  alter column activated_at set not null;

-- 2. The history of account memberships. Append-only for everyone (rule 4).

-- account_member keeps only the present state of a person, so this table is where "who made whom
-- an owner, and when" stays. seq gives the order: created_at is the start of the transaction, and
-- of two calls the one that waited for the account row may have started first. No grant: the
-- application reads it only through app_account_events and writes it only through the functions.
create table account_member_event (
  id         uuid primary key default uuidv7(),
  seq        bigint generated always as identity,
  account_id uuid not null references account (id),
  user_id    uuid not null references app_user (id),
  action     text not null
             check (action in ('owner_added', 'owner_removed', 'person_removed', 'person_restored')),
  created_at timestamptz not null default now(),
  created_by uuid not null references app_user (id)
);

create index account_member_event_person_idx on account_member_event (account_id, user_id, seq);

create function account_member_event_append_only() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  raise exception 'account_member_event is append-only: % is not allowed', tg_op
    using errcode = 'QK001';
end
$fn$;

revoke all on function account_member_event_append_only() from public;

create trigger account_member_event_no_update_delete
  before update or delete on account_member_event
  for each row execute function account_member_event_append_only();

create trigger account_member_event_no_truncate
  before truncate on account_member_event
  for each statement execute function account_member_event_append_only();

-- 3. The last owner.

-- Refuses the statement that takes the last active owner from an account (QK014): by role, by
-- active, by moving the row to another account or by removing it. The functions below check the
-- same themselves and answer 'last_owner'; this stops every other way of writing the table.
--
-- The account row is locked before the other owners are counted, so of two transactions that each
-- take one of the last two owners the second waits and then sees the first one's change. That
-- needs a snapshot taken after the wait: outside READ COMMITTED the trigger raises QK012. It runs
-- after the statement, so one statement that hands the ownership over passes.
create function account_member_last_owner() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'account_member cannot be truncated: every account keeps an active owner'
      using errcode = 'QK014';
  end if;
  if not (old.account_role = 'owner' and old.active) then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if new.account_role = 'owner' and new.active and new.account_id = old.account_id then
      return null;
    end if;
  end if;

  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'account_member: ending an ownership requires the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform 1 from public.account as a where a.id = old.account_id for no key update;
  if not exists (select 1 from public.account_member as m
                  where m.account_id = old.account_id
                    and m.account_role = 'owner'
                    and m.active) then
    raise exception 'account %: the last active owner cannot be taken away', old.account_id
      using errcode = 'QK014';
  end if;
  return null;
end
$fn$;

revoke all on function account_member_last_owner() from public;

create trigger account_member_last_owner
  after update or delete on account_member
  for each row execute function account_member_last_owner();

create trigger account_member_no_truncate
  before truncate on account_member
  for each statement execute function account_member_last_owner();

-- ALWAYS: the triggers fire even with session_replication_role = replica.
alter table account_member_event enable always trigger account_member_event_no_update_delete;
alter table account_member_event enable always trigger account_member_event_no_truncate;
alter table account_member enable always trigger account_member_last_owner;
alter table account_member enable always trigger account_member_no_truncate;

-- 4. The functions of 0008, 0009 and 0010 count active memberships only.

-- 0008; the ownership half of the visibility rule asks for active.
create or replace function app_can_see_project(p_user pg_catalog.uuid, p_project_id pg_catalog.uuid)
returns pg_catalog.bool
language sql stable
set search_path = ''
as $fn$
  select exists (
    select 1
      from public.project as p
      join public.account as a on a.id = p.account_id
     where p.id = p_project_id
       and a.status = 'active'
       and (exists (select 1 from public.account_member as m
                     where m.account_id = p.account_id
                       and m.user_id = p_user
                       and m.account_role = 'owner'
                       and m.active)
            or exists (select 1 from public.project_member as pm
                        where pm.project_id = p.id
                          and pm.account_id = p.account_id
                          and pm.user_id = p_user
                          and pm.active)))
$fn$;

-- 0010 (cap 3); a repeated request is a replay only for a creator who is still an active member.
create or replace function app_account_create(
  p_token_hash pg_catalog.bytea,
  p_account_id pg_catalog.uuid,
  p_name pg_catalog.text
) returns table (outcome pg_catalog.text, account_id pg_catalog.uuid, name pg_catalog.text,
                 status pg_catalog.text, created_at pg_catalog.timestamptz)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text := pg_catalog.btrim(p_name, ' ');
  v_user pg_catalog.uuid;
  v_by pg_catalog.uuid;
  v_id pg_catalog.uuid;
  v_stored pg_catalog.text;
  v_status pg_catalog.text;
  v_at pg_catalog.timestamptz;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: app_account_create requires the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_account_id is null then
    raise exception 'app: invalid argument p_account_id' using errcode = 'QK010';
  end if;
  if not public.qualitek_label_ok(v_name, 120) then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return query select 'not_authenticated'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.timestamptz;
    return;
  end if;

  perform 1 from public.app_user as u where u.id = v_user for no key update;

  select a.created_by, a.name, a.status, a.created_at into v_by, v_stored, v_status, v_at
    from public.account as a where a.id = p_account_id;
  if found then
    if v_by = v_user
       and exists (select 1 from public.account_member as m
                    where m.account_id = p_account_id and m.user_id = v_user
                      and m.active) then
      return query select 'replayed'::pg_catalog.text, p_account_id, v_stored, v_status, v_at;
    else
      return query select 'conflict'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.timestamptz;
    end if;
    return;
  end if;

  if (select pg_catalog.count(*) from public.account as a where a.created_by = v_user) >= 3 then
    return query select 'limit_reached'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.timestamptz;
    return;
  end if;

  -- Another user may insert the same id at the same moment (their lock is another row): the
  -- conflict is resolved by the primary key, never raised.
  insert into public.account as a (id, name, status, created_by)
  values (p_account_id, v_name, 'active', v_user)
  on conflict do nothing
  returning a.id, a.name, a.status, a.created_at into v_id, v_stored, v_status, v_at;
  if v_id is null then
    return query select 'conflict'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.timestamptz;
    return;
  end if;

  insert into public.account_member (account_id, user_id, account_role, created_by)
  values (p_account_id, v_user, 'owner', v_user);

  return query select 'created'::pg_catalog.text, v_id, v_stored, v_status, v_at;
end
$fn$;

-- 0010 (cap 10); the role is read from an active membership, so a former owner gets 'not_found'.
create or replace function app_project_create(
  p_token_hash pg_catalog.bytea,
  p_project_id pg_catalog.uuid,
  p_account_id pg_catalog.uuid,
  p_name pg_catalog.text,
  p_code pg_catalog.text,
  p_timezone pg_catalog.text
) returns table (outcome pg_catalog.text, project_id pg_catalog.uuid, name pg_catalog.text,
                 code pg_catalog.text, timezone pg_catalog.text, status pg_catalog.text,
                 created_at pg_catalog.timestamptz)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text := pg_catalog.btrim(p_name, ' ');
  v_user pg_catalog.uuid;
  v_role pg_catalog.text;
  v_stored pg_catalog.text;
  v_status pg_catalog.text;
  v_account pg_catalog.uuid;
  v_by pg_catalog.uuid;
  v_id pg_catalog.uuid;
  v_code pg_catalog.text;
  v_zone pg_catalog.text;
  v_at pg_catalog.timestamptz;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: app_project_create requires the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_account_id is null then
    raise exception 'app: invalid argument p_account_id' using errcode = 'QK010';
  end if;
  if not public.qualitek_label_ok(v_name, 120) then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;
  if p_code is not null
     and p_code operator(pg_catalog.!~) '^[A-Z0-9][A-Z0-9_-]{0,19}$' then
    raise exception 'app: invalid argument p_code' using errcode = 'QK010';
  end if;
  if p_timezone is null
     or pg_catalog.starts_with(p_timezone, 'posix/')
     or pg_catalog.starts_with(p_timezone, 'right/')
     or p_timezone in ('localtime', 'posixrules', 'Factory')
     or not exists (select 1 from pg_catalog.pg_timezone_names as z where z.name = p_timezone) then
    raise exception 'app: invalid argument p_timezone' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return query select 'not_authenticated'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz;
    return;
  end if;

  -- Twice: first without a lock (a caller who is not an owner stops here and locks nothing),
  -- then under the lock on the account row, so a status or role change cannot slip between the
  -- check and the insert.
  for v_pass in 1..2 loop
    if v_pass = 2 then
      perform 1 from public.account as a where a.id = p_account_id for no key update;
    end if;
    select a.status into v_status from public.account as a where a.id = p_account_id;
    select m.account_role into v_role
      from public.account_member as m
     where m.account_id = p_account_id and m.user_id = v_user and m.active;
    if v_status is distinct from 'active' or v_role is null then
      return query select 'not_found'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
        null::pg_catalog.text, null::pg_catalog.timestamptz;
      return;
    end if;
    if v_role <> 'owner' then
      return query select 'forbidden'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
        null::pg_catalog.text, null::pg_catalog.timestamptz;
      return;
    end if;
  end loop;

  select p.account_id, p.created_by, p.name, p.code, p.timezone, p.status, p.created_at
    into v_account, v_by, v_stored, v_code, v_zone, v_status, v_at
    from public.project as p where p.id = p_project_id;
  if found then
    if v_account = p_account_id and v_by = v_user then
      return query select 'replayed'::pg_catalog.text, p_project_id, v_stored, v_code, v_zone,
        v_status, v_at;
    else
      return query select 'conflict'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
        null::pg_catalog.text, null::pg_catalog.timestamptz;
    end if;
    return;
  end if;

  if (select pg_catalog.count(*) from public.project as p
       where p.account_id = p_account_id) >= 10 then
    return query select 'limit_reached'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz;
    return;
  end if;

  if p_code is not null and exists (select 1 from public.project as p
                                     where p.account_id = p_account_id and p.code = p_code) then
    return query select 'code_taken'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz;
    return;
  end if;

  -- The same id from another account at the same moment (another lock) ends in the primary key,
  -- and the code in the unique index; neither is raised. Which one it was is read afterwards.
  insert into public.project as p (id, account_id, name, code, timezone, status, created_by)
  values (p_project_id, p_account_id, v_name, p_code, p_timezone, 'active', v_user)
  on conflict do nothing
  returning p.id, p.name, p.code, p.timezone, p.status, p.created_at
    into v_id, v_stored, v_code, v_zone, v_status, v_at;
  if v_id is null then
    return query
    select case when exists (select 1 from public.project as p where p.id = p_project_id)
                then 'conflict' else 'code_taken' end::pg_catalog.text,
           null::pg_catalog.uuid, null::pg_catalog.text, null::pg_catalog.text,
           null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.timestamptz;
    return;
  end if;

  insert into public.project_member (account_id, project_id, user_id, role_keys, party_id,
                                     active, created_by)
  values (p_account_id, v_id, v_user, '{}'::pg_catalog.text[], null, true, v_user);

  return query select 'created'::pg_catalog.text, v_id, v_stored, v_code, v_zone, v_status, v_at;
end
$fn$;

-- 0008; in both halves: a former owner who still works in a project of the account finds the
-- account through that project, without a role.
create or replace function app_my_accounts(p_token_hash pg_catalog.bytea)
returns table (account_id pg_catalog.uuid, name pg_catalog.text, status pg_catalog.text,
               account_role pg_catalog.text)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return;
  end if;
  return query
  select a.id, a.name, a.status, m.account_role
    from public.account_member as m
    join public.account as a on a.id = m.account_id
   where m.user_id = v_user and m.active
  union all
  select a.id, a.name, a.status, null::pg_catalog.text
    from public.account as a
   where a.status = 'active'
     and exists (select 1
                   from public.project_member as pm
                   join public.project as p on p.id = pm.project_id
                                           and p.account_id = pm.account_id
                  where pm.user_id = v_user and pm.active and p.account_id = a.id)
     and not exists (select 1 from public.account_member as m
                      where m.account_id = a.id and m.user_id = v_user
                        and m.active)
  order by 2, 1;
end
$fn$;

-- 0008; the projects of owned accounts only while the ownership is active.
create or replace function app_my_projects(p_token_hash pg_catalog.bytea)
returns table (project_id pg_catalog.uuid, account_id pg_catalog.uuid, name pg_catalog.text,
               code pg_catalog.text, timezone pg_catalog.text, status pg_catalog.text,
               has_definition pg_catalog.bool, created_at pg_catalog.timestamptz)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return;
  end if;
  return query
  with visible as (
    select p.id
      from public.account_member as m
      join public.project as p on p.account_id = m.account_id
     where m.user_id = v_user and m.account_role = 'owner' and m.active
    union
    select pm.project_id
      from public.project_member as pm
     where pm.user_id = v_user and pm.active
  )
  select p.id, p.account_id, p.name, p.code, p.timezone, p.status,
         p.current_definition_id is not null, p.created_at
    from visible as v
    join public.project as p on p.id = v.id
    join public.account as a on a.id = p.account_id
   where a.status = 'active'
   order by 3, 1;
end
$fn$;

-- 0008; in the join and not in the where clause: a former owner who is still a member of the
-- project gets the row, without an account role.
create or replace function app_project_access(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (account_id pg_catalog.uuid, account_role pg_catalog.text,
               is_member pg_catalog.bool, role_keys pg_catalog.text[], party_id pg_catalog.uuid,
               project_status pg_catalog.text, has_definition pg_catalog.bool)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null or not public.app_can_see_project(v_user, p_project_id) then
    return;
  end if;
  return query
  select p.account_id, m.account_role, pm.id is not null,
         coalesce(pm.role_keys, '{}'::pg_catalog.text[]), pm.party_id, p.status,
         p.current_definition_id is not null
    from public.project as p
    left join public.account_member as m
           on m.account_id = p.account_id and m.user_id = v_user and m.active
    left join public.project_member as pm
           on pm.project_id = p.id and pm.account_id = p.account_id
          and pm.user_id = v_user and pm.active
   where p.id = p_project_id;
end
$fn$;

-- 0009; in the join, so an inactive membership is "not a member of the account".
create or replace function app_project_install_owner(p_token_hash pg_catalog.bytea,
                                          p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, user_id pg_catalog.uuid, account_id pg_catalog.uuid)
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
  v_account pg_catalog.uuid;
  v_status pg_catalog.text;
  v_role pg_catalog.text;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: the package installation functions require the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return query select 'not_authenticated'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.uuid;
    return;
  end if;

  for v_pass in 1..2 loop
    if v_pass = 2 then
      perform 1 from public.account as a where a.id = v_account for share;
      perform 1 from public.project as p where p.id = p_project_id for no key update;
    end if;
    select p.account_id, a.status, m.account_role into v_account, v_status, v_role
      from public.project as p
      join public.account as a on a.id = p.account_id
      left join public.account_member as m on m.account_id = p.account_id and m.user_id = v_user
                                          and m.active
     where p.id = p_project_id;
    if v_status is distinct from 'active' or v_role is null then
      return query select 'not_found'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.uuid;
      return;
    end if;
    if v_role <> 'owner' then
      return query select 'forbidden'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.uuid;
      return;
    end if;
  end loop;

  return query select 'owner'::pg_catalog.text, v_user, v_account;
end
$fn$;

-- 0009, with one more change: an inactive project membership of the caller, whose active
-- ownership is proven at that point, becomes active again with the admin roles. The answer
-- 'member_inactive' was a dead end: the only owner of an account could never install packages in
-- a project they had left. The party of the row stays, as for an active one.
create or replace function app_project_install_roles(p_token_hash pg_catalog.bytea,
                                          p_project_id pg_catalog.uuid,
                                          p_install_patch_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, role_keys pg_catalog.text[])
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_outcome pg_catalog.text;
  v_user pg_catalog.uuid;
  v_account pg_catalog.uuid;
  v_roles pg_catalog.jsonb;
  v_keys pg_catalog.text[];
  v_member pg_catalog.uuid;
  v_active pg_catalog.bool;
begin
  if p_install_patch_id is null then
    raise exception 'app: invalid argument p_install_patch_id' using errcode = 'QK010';
  end if;
  select o.outcome, o.user_id, o.account_id into v_outcome, v_user, v_account
    from public.app_project_install_owner(p_token_hash, p_project_id) as o;
  if v_outcome <> 'owner' then
    return query select v_outcome, null::pg_catalog.text[];
    return;
  end if;

  select v.document -> 'roles' into v_roles
    from public.definition_patch as dp
    join public.project as p on p.id = dp.project_id
                            and p.current_definition_id = dp.result_version_id
    join public.definition_version as v on v.id = dp.result_version_id
                                       and v.project_id = dp.project_id
                                       and v.source = 'package_install'
   where dp.id = p_install_patch_id
     and dp.project_id = p_project_id
     and dp.base_version_id is null
     and dp.status = 'applied'
     and dp.decided_by = v_user
     and dp.decided_at = pg_catalog.now();
  if not found then
    return query select 'invalid_install'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  if pg_catalog.jsonb_typeof(v_roles) = 'object' then
    select pg_catalog.array_agg(r.key order by r.key collate pg_catalog."C") into v_keys
      from pg_catalog.jsonb_each(v_roles) as r(key, role)
     where r.role -> 'definition' = '"edit"'::pg_catalog.jsonb
       and r.role -> 'manage_users' = 'true'::pg_catalog.jsonb
       and r.role -> 'party_scope' = '"all"'::pg_catalog.jsonb;
  end if;
  if v_keys is null then
    return query select 'no_admin_role'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  select pm.id, pm.active into v_member, v_active
    from public.project_member as pm
   where pm.project_id = p_project_id and pm.user_id = v_user
     for no key update;
  if not found then
    insert into public.project_member (account_id, project_id, user_id, role_keys, party_id,
                                       active, created_by)
    values (v_account, p_project_id, v_user, v_keys, null, true, v_user);
  elsif v_active then
    update public.project_member as pm set role_keys = v_keys where pm.id = v_member;
  else
    update public.project_member as pm
       set role_keys = v_keys, active = true, activated_at = pg_catalog.now()
     where pm.id = v_member;
  end if;

  return query select 'granted'::pg_catalog.text, v_keys;
end
$fn$;

-- 0009; an active project member blocks unless they are an active owner of the account.
create or replace function app_project_uninstall_roles(p_token_hash pg_catalog.bytea,
                                            p_project_id pg_catalog.uuid,
                                            p_revert_patch_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, roles_cleared pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_outcome pg_catalog.text;
  v_user pg_catalog.uuid;
  v_cleared pg_catalog.int4;
begin
  if p_revert_patch_id is null then
    raise exception 'app: invalid argument p_revert_patch_id' using errcode = 'QK010';
  end if;
  select o.outcome, o.user_id into v_outcome, v_user
    from public.app_project_install_owner(p_token_hash, p_project_id) as o;
  if v_outcome <> 'owner' then
    return query select v_outcome, null::pg_catalog.int4;
    return;
  end if;

  if not exists (select 1
                   from public.definition_patch as dp
                   join public.project as p on p.id = dp.project_id
                                           and p.current_definition_id is null
                  where dp.id = p_revert_patch_id
                    and dp.project_id = p_project_id
                    and dp.status = 'reverted'
                    and dp.result_version_id is null
                    and dp.decided_by = v_user
                    and dp.decided_at = pg_catalog.now()) then
    return query select 'invalid_revert'::pg_catalog.text, null::pg_catalog.int4;
    return;
  end if;

  if exists (select 1
               from public.project_member as pm
              where pm.project_id = p_project_id
                and pm.active
                and not exists (select 1 from public.account_member as m
                                 where m.account_id = pm.account_id
                                   and m.user_id = pm.user_id
                                   and m.account_role = 'owner'
                                   and m.active)) then
    return query select 'in_use'::pg_catalog.text, null::pg_catalog.int4;
    return;
  end if;

  update public.project_member as pm set role_keys = '{}'::pg_catalog.text[]
   where pm.project_id = p_project_id and pg_catalog.cardinality(pm.role_keys) > 0;
  get diagnostics v_cleared = row_count;

  return query select 'cleared'::pg_catalog.text, v_cleared;
end
$fn$;
