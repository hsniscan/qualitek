-- Company accounts, projects and project access (decision 0011, İş 3b).
--
-- project, account_member and project_member have FORCE ROW LEVEL SECURITY: their policies apply
-- to the table owner too. The SECURITY DEFINER functions below run as that owner, so they see rows
-- only when the owner bypasses row level security (superuser or BYPASSRLS). The first statement
-- stops the migration otherwise (QK011, db/migrations/README.md). Consequence: inside these
-- functions row level security is no backstop at all. Every query filters by the user the function
-- resolved itself from the session token hash, and only the tests guarantee that it does.
--
-- Every function: set search_path = '' and every object schema-qualified, types included (with an
-- empty search_path the caller's temporary schema is still searched first for relations and type
-- names); no dynamic SQL; PUBLIC revoked. The five app_* functions are SECURITY DEFINER and only
-- qualitek_app_access may run them; the two app_* helpers cannot be run by the application at all.
-- Caps are constants written here, never parameters. Invalid arguments raise QK010; the message
-- names the argument, never its value. The two creation functions raise QK012 outside READ
-- COMMITTED: at a higher level the cap count reads the snapshot taken before the row lock.
do $guard$
begin
  if not exists (select 1 from pg_catalog.pg_roles as r
                  where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception using
      errcode = 'QK011',
      message = '0008: göçleri çalıştıran rol süper kullanıcı ya da BYPASSRLS yetkili olmalı / '
                'the migration owner must be superuser or have BYPASSRLS',
      hint = 'SECURITY DEFINER işlevler FORCE RLS tablolarını sahip olarak okur (karar 0011 §5) / '
             'definer functions read FORCE RLS tables as the owner (decision 0011 §5).';
  end if;
end
$guard$;

-- The label rule (decision 0011 §2): 1 to p_max characters (code points), none of the forbidden
-- characters of 0007's display-name rule, at least one letter or digit ([[:alnum:]] under the
-- builtin pg_unicode_fast collation, not counting the four Hangul fillers). Exactly the check
-- auth_register makes on a display name with p_max 100 (0007 is committed and keeps its own copy;
-- db/tests/labels.test.ts asserts they agree). Trimming is not part of the rule: the functions
-- trim ASCII spaces before they call it and the CHECK constraints require the stored value trimmed.
-- Pure and IMMUTABLE. The application may run it: a CHECK constraint calls it on every insert and
-- update of account and project, and PostgreSQL checks EXECUTE on functions in constraints as the
-- current user. It reads no table and returns only a boolean about its arguments.
create function qualitek_label_ok(p_value pg_catalog.text, p_max pg_catalog.int4)
returns pg_catalog.bool
language sql immutable
set search_path = ''
as $fn$
  select coalesce(
    pg_catalog.char_length(p_value) between 1 and p_max
    and p_value operator(pg_catalog.!~)
        ('[\u0001-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B\u200E\u200F\u2028-\u202E'
         '\u2060-\u206F\uFEFF\uFFF9-\uFFFB\U000E0000-\U000E007F]')
    and (p_value collate pg_catalog.pg_unicode_fast) operator(pg_catalog.~)
        '(?![\u115F\u1160\u3164\uFFA0])[[:alnum:]]',
    false)
$fn$;

revoke all on function qualitek_label_ok(pg_catalog.text, pg_catalog.int4) from public;
grant execute on function qualitek_label_ok(pg_catalog.text, pg_catalog.int4)
  to qualitek_app_access;

-- Names and codes (decision 0011 §2). The dev database holds no account and no project when this
-- runs. A CHECK constraint is not a function body: its names are resolved once, when it is
-- created, and stored as object ids, so the caller's search_path never changes what it calls.
-- The project function is written schema-qualified to say which one is meant.
alter table account add constraint account_name_check
  check (public.qualitek_label_ok(name, 120) and name = pg_catalog.btrim(name, ' '));
alter table project add constraint project_name_check
  check (public.qualitek_label_ok(name, 120) and name = pg_catalog.btrim(name, ' '));
alter table project add constraint project_code_check
  check (code is null or code ~ '^[A-Z0-9][A-Z0-9_-]{0,19}$');

create unique index project_account_code_key on project (account_id, code) where code is not null;
create index account_member_user_idx on account_member (user_id);
create index project_member_user_idx on project_member (user_id) where active;
create index project_account_idx on project (account_id);
create index account_created_by_idx on account (created_by);

-- With app.project_id set (a request inside a project, decision 0011 §4) only that project's row
-- is visible; with the account only, every project of the account.
drop policy account_isolation on project;
create policy account_isolation on project
  using (account_id = nullif(current_setting('app.account_id', true), '')::uuid
         and (nullif(current_setting('app.project_id', true), '') is null
              or id = nullif(current_setting('app.project_id', true), '')::uuid))
  with check (account_id = nullif(current_setting('app.account_id', true), '')::uuid
              and (nullif(current_setting('app.project_id', true), '') is null
                   or id = nullif(current_setting('app.project_id', true), '')::uuid));

-- Projects and account memberships are created only by the functions below. Revoking UPDATE on
-- the table also revokes the column grant of 0001 (account_role). project_member is an input of
-- the visibility rule: the application may read it and update party_id only; nobody else is added
-- in 3b, and memberships return in 3d through functions (decision 0011 §1).
revoke insert on project from qualitek_app_access;
revoke insert, update on account_member from qualitek_app_access;
revoke insert on project_member from qualitek_app_access;
revoke update (active, role_keys) on project_member from qualitek_app_access;

-- The user of a valid session: not revoked, not past expires_at, used within the last 7 days (the
-- rule of auth_session_user). Null for any other token. Never moves last_seen_at.
create function app_session_user_id(p_token_hash pg_catalog.bytea)
returns pg_catalog.uuid
language sql stable
set search_path = ''
as $fn$
  select s.user_id
    from public.app_session as s
   where s.token_hash = p_token_hash
     and s.revoked_at is null
     and pg_catalog.now() < s.expires_at
     and pg_catalog.now() - s.last_seen_at <= '7 days'::pg_catalog.interval
$fn$;

revoke all on function app_session_user_id(pg_catalog.bytea) from public;

-- The one visibility rule (decision 0011 §1): the project exists, its account is active, and the
-- user owns the account or has an active membership of the project. An archived project stays
-- visible. project_manager and member give no account-wide visibility.
create function app_can_see_project(p_user pg_catalog.uuid, p_project_id pg_catalog.uuid)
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
                       and m.account_role = 'owner')
            or exists (select 1 from public.project_member as pm
                        where pm.project_id = p.id
                          and pm.account_id = p.account_id
                          and pm.user_id = p_user
                          and pm.active)))
$fn$;

revoke all on function app_can_see_project(pg_catalog.uuid, pg_catalog.uuid) from public;

-- Opens a company account (decision 0011 §1, §3). The account id is made by the client, once per
-- form. Runs only in READ COMMITTED (QK012). Locks the user's row, so one user's calls run one
-- after another: the cap of 20 accounts created by the user is counted under that lock, and a
-- repeated id finds the first call's row. Same id, same creator who is still a member: 'replayed'
-- with the stored row. Same id, anyone else: 'conflict', nothing about that account. The name is
-- trimmed of ASCII spaces, then checked by the label rule.
create function app_account_create(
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
                    where m.account_id = p_account_id and m.user_id = v_user) then
      return query select 'replayed'::pg_catalog.text, p_account_id, v_stored, v_status, v_at;
    else
      return query select 'conflict'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.timestamptz;
    end if;
    return;
  end if;

  if (select pg_catalog.count(*) from public.account as a where a.created_by = v_user) >= 20 then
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

revoke all on function app_account_create(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text)
  from public;
grant execute on function app_account_create(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text)
  to qualitek_app_access;

-- Opens a project in an account (decision 0011 §1–§3). Only an owner of an active account may.
-- Runs only in READ COMMITTED (QK012). "No such account", "account not active" and "not a member"
-- are one answer: 'not_found'. A member who is not an owner gets 'forbidden'. Both are decided
-- first without a lock, so a caller who is not an owner can neither hold the account row nor
-- learn from waiting that it exists. Only then is the account row locked and status and role read
-- again under the lock, so the account's calls run one after another: the cap of 200 projects and
-- the code check are made under that lock. The code is optional and checked as given (the API
-- makes it upper case); the time zone must be a name in pg_timezone_names, exactly, and not one
-- whose meaning depends on the server (posix/ and right/ trees, localtime, posixrules, Factory).
-- Adds the creator as a project member without roles (roles come with the package in 3c).
create function app_project_create(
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
     where m.account_id = p_account_id and m.user_id = v_user;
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
       where p.account_id = p_account_id) >= 200 then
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

revoke all on function app_project_create(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text, pg_catalog.text) from public;
grant execute on function app_project_create(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text, pg_catalog.text) to qualitek_app_access;

-- The session user's accounts: every account they are a member of (any status, with their role),
-- and every active account owning a project they see through a project membership only (role
-- null). Ordered by name, then id. No row for an invalid session.
create function app_my_accounts(p_token_hash pg_catalog.bytea)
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
   where m.user_id = v_user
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
                      where m.account_id = a.id and m.user_id = v_user)
  order by 2, 1;
end
$fn$;

revoke all on function app_my_accounts(pg_catalog.bytea) from public;
grant execute on function app_my_accounts(pg_catalog.bytea) to qualitek_app_access;

-- The session user's projects: exactly those app_can_see_project allows, written as joins from
-- the user's own memberships (the user indexes), never the predicate over every project. A test
-- compares the two on a seeded database. Ordered by name, then id. No row for an invalid session.
create function app_my_projects(p_token_hash pg_catalog.bytea)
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
     where m.user_id = v_user and m.account_role = 'owner'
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

revoke all on function app_my_projects(pg_catalog.bytea) from public;
grant execute on function app_my_projects(pg_catalog.bytea) to qualitek_app_access;

-- The scope question (decision 0011 §4, §5): one row when the session is valid and
-- app_can_see_project allows the project; no row otherwise, the same for a project that does not
-- exist, one the user cannot see, an inactive account and an invalid session. account_role is null
-- without an account membership; is_member, role_keys and party_id come from an active project
-- membership (false, empty, null without one).
create function app_project_access(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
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
           on m.account_id = p.account_id and m.user_id = v_user
    left join public.project_member as pm
           on pm.project_id = p.id and pm.account_id = p.account_id
          and pm.user_id = v_user and pm.active
   where p.id = p_project_id;
end
$fn$;

revoke all on function app_project_access(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_project_access(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;
