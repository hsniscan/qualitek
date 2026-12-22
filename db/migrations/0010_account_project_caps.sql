-- Lower caps for accounts and projects (decision 0011, "Sonradan karara bağlananlar" 4; İş 3d
-- preparation): 3 company accounts created by one user (was 20) and 10 projects in one account
-- (was 200), the same for everyone.
--
-- Both functions are the bodies of 0008 with only the cap changed; what they answer and why is
-- described there. "create or replace" keeps the owner and the privileges: PUBLIC stays revoked
-- and only qualitek_app_access may run them.
--
-- A user or an account already above the new cap loses nothing: the caps are read only when a new
-- row is about to be created, so existing accounts and projects stay visible and usable, and a
-- repeated request for one of them still answers 'replayed'. Nothing new is created until the
-- count is below the cap. Every row counts, whatever its status.

-- At most 3 accounts created by one user, counted under the lock on the user's row.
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
                    where m.account_id = p_account_id and m.user_id = v_user) then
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

-- At most 10 projects in one account, counted under the lock on the account row.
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
