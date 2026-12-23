-- A project in the trash (decision 0026 §2, §3): its account owner deletes it by writing its name, it
-- is closed to everybody and counts in no cap, and for 720 hours an owner can open it again. Nothing
-- but the project's own row changes, so everything comes back as it was. Deleting for good is a
-- later part (S-5); nothing here removes a row.
--
-- "Not deleted" is asked where a project is made visible, not by every caller: the functions below
-- are the ones of earlier migrations with that one condition added. Which function answers what in
-- a deleted project is written down, for every function the application may run, in
-- db/tests/project-deleted-paths.test.ts; a new one fails there until it has a line.
--
-- project.trash_days is about the records of a project and is not read here.
--
-- Order: this migration first, then the server; the server before this one runs with it, but for the
-- moment in which app_project_create is replaced. The functions follow the rules at the top of 0008.

-- 1. The row. Nothing but the two functions of part 3 writes these columns: the application's right
-- to update project is given column by column (0001, 0018), and a new column is not in it.
alter table project
  add column deleted_at timestamptz,
  add column deleted_by uuid references app_user (id),
  add constraint project_deleted_check check ((deleted_at is null) = (deleted_by is null));

-- A deleted project gives its code back at once.
drop index project_account_code_key;
create unique index project_account_code_key on project (account_id, code)
  where code is not null and deleted_at is null;

-- 2. Helpers, closed to the application.

-- Until when a project deleted at this moment can be opened again: 30 days of 24 hours. The number
-- is written here and nowhere else; the list, opening again and the cap on deleted projects ask this.
create function app_project_restore_until(p_deleted_at pg_catalog.timestamptz)
returns pg_catalog.timestamptz
language sql stable
set search_path = ''
as $fn$
  select p_deleted_at + '720 hours'::pg_catalog.interval
$fn$;

revoke all on function app_project_restore_until(pg_catalog.timestamptz) from public;

-- A name as a person reads it on the page, to compare with what they wrote: composed letters, every
-- run of spaces one space, none at the ends. qualitek_label_ok allows two spaces and a no-break space
-- inside a name (they come from spreadsheets) and a browser shows both as one space; compared as they
-- are, such a project could never be deleted. The case of the letters counts. The page opens its
-- button by the same rule (apps/web/src/projects/same-name.ts).
create function app_name_as_read(p_name pg_catalog.text)
returns pg_catalog.text
language sql immutable
set search_path = ''
as $fn$
  select pg_catalog.btrim(
    pg_catalog.regexp_replace(
      pg_catalog.normalize(p_name, 'NFC'),
      '[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+',
      ' ', 'g'),
    ' ')
$fn$;

revoke all on function app_name_as_read(pg_catalog.text) from public;

-- The first steps of deleting a project and of opening it again: app_account_owner_lock (the caller
-- is an owner; the account row FOR NO KEY UPDATE, because opening again counts the projects), then
-- the turn of the project and its row, in the order of every path that locks both (decision 0018).
-- What runs in the project is waited for; what comes after asks app_can_see_project under its own
-- lock. 'account_inactive' unless the account is active, 'not_found' for a project of another
-- account; neither has locked a project. With 'locked', the row is read under the lock.
create function app_project_trash_lock(p_token_hash pg_catalog.bytea,
                                       p_account_id pg_catalog.uuid,
                                       p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, user_id pg_catalog.uuid, name pg_catalog.text,
               code pg_catalog.text, deleted_at pg_catalog.timestamptz)
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
begin
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_account_owner_lock(p_token_hash, p_account_id);
  outcome := case
    when v_at.outcome <> 'owner' then v_at.outcome
    when v_at.account_status <> 'active' then 'account_inactive'
    when not exists (select 1 from public.project as p
                      where p.id = p_project_id and p.account_id = p_account_id) then 'not_found'
  end;
  if outcome is not null then
    return next;
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(public.app_project_lock_key(p_project_id));
  perform 1 from public.project as p where p.id = p_project_id for no key update;
  return query
  select 'locked'::pg_catalog.text, v_at.user_id, p.name, p.code, p.deleted_at
    from public.project as p where p.id = p_project_id;
end
$fn$;

revoke all on function app_project_trash_lock(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;

-- 3. Deleting, opening again and the list.

-- Deletes a project: only an owner of its active account, who writes its name ('name_mismatch'
-- otherwise, app_name_as_read). Asked again for a deleted project it answers the same and writes
-- nothing: who deleted it, and when, stay. restore_until and changed with 'deleted' only; changed is
-- false for that second time, so that the server logs who deleted it once.
create function app_project_delete(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                   p_project_id pg_catalog.uuid, p_name pg_catalog.text)
returns table (outcome pg_catalog.text, restore_until pg_catalog.timestamptz,
               changed pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
begin
  if p_name is null then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_project_trash_lock(p_token_hash, p_account_id, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome, null::pg_catalog.timestamptz, null::pg_catalog.bool;
    return;
  end if;
  if public.app_name_as_read(p_name) <> public.app_name_as_read(v_at.name) then
    return query select 'name_mismatch'::pg_catalog.text, null::pg_catalog.timestamptz,
                        null::pg_catalog.bool;
    return;
  end if;

  if v_at.deleted_at is null then
    update public.project as p set deleted_at = pg_catalog.now(), deleted_by = v_at.user_id
     where p.id = p_project_id;
  end if;
  return query
  select 'deleted'::pg_catalog.text, public.app_project_restore_until(p.deleted_at),
         v_at.deleted_at is null
    from public.project as p where p.id = p_project_id;
end
$fn$;

revoke all on function app_project_delete(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text) from public;
grant execute on function app_project_delete(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text) to qualitek_app_access;

-- Opens a deleted project again: any owner of its active account, until app_project_restore_until
-- ('expired' from that moment on), while the account has room ('limit_reached'). A code another
-- project was given meanwhile stays with that one: this project comes back without a code, and
-- code_dropped says so. Asked again for an open project it answers 'restored', writes nothing and
-- says so: changed is false. code_dropped and changed with 'restored' only.
create function app_project_restore(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                    p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, code_dropped pg_catalog.bool, changed pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_taken pg_catalog.bool;
begin
  select * into v_at from public.app_project_trash_lock(p_token_hash, p_account_id, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome, null::pg_catalog.bool, null::pg_catalog.bool;
    return;
  end if;
  if v_at.deleted_at is null then
    return query select 'restored'::pg_catalog.text, false, false;
    return;
  end if;
  if public.app_project_restore_until(v_at.deleted_at) <= pg_catalog.now() then
    return query select 'expired'::pg_catalog.text, null::pg_catalog.bool, null::pg_catalog.bool;
    return;
  end if;
  if (select pg_catalog.count(*) from public.project as p
       where p.account_id = p_account_id and p.deleted_at is null)
     >= public.app_project_cap(p_account_id) then
    return query select 'limit_reached'::pg_catalog.text, null::pg_catalog.bool, null::pg_catalog.bool;
    return;
  end if;

  v_taken := exists (select 1 from public.project as p
                      where p.account_id = p_account_id and p.code = v_at.code
                        and p.deleted_at is null);
  update public.project as p
     set deleted_at = null, deleted_by = null, code = case when v_taken then null else p.code end
   where p.id = p_project_id;
  return query select 'restored'::pg_catalog.text, v_taken, true;
end
$fn$;

revoke all on function app_project_restore(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;
grant execute on function app_project_restore(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  to qualitek_app_access;

-- The deleted projects a person is told about, while they can still be opened again: those of the
-- accounts they own and those they are an active member of. Not in a suspended account, whose
-- projects nobody sees either; in a closed one, yes. The account's name comes along because
-- app_my_accounts no longer returns an account whose only project for this person is deleted.
-- can_restore: they own the account and it is active. Who deleted it is not said.
create function app_my_deleted_projects(p_token_hash pg_catalog.bytea)
returns table (project_id pg_catalog.uuid, account_id pg_catalog.uuid,
               account_name pg_catalog.text, name pg_catalog.text, code pg_catalog.text,
               timezone pg_catalog.text, restore_until pg_catalog.timestamptz,
               can_restore pg_catalog.bool)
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
  with told as (
    select p.id, true as owned
      from public.account_member as m
      join public.project as p on p.account_id = m.account_id
     where m.user_id = v_user and m.account_role = 'owner' and m.active
    union all
    select pm.project_id, false
      from public.project_member as pm
     where pm.user_id = v_user and pm.active
  ), once as (
    select t.id, pg_catalog.bool_or(t.owned) as owned from told as t group by t.id
  )
  select p.id, p.account_id, a.name, p.name, p.code, p.timezone, u.until,
         o.owned and a.status = 'active'
    from once as o
    join public.project as p on p.id = o.id
    join public.account as a on a.id = p.account_id
   cross join lateral (select public.app_project_restore_until(p.deleted_at) as until) as u
   where p.deleted_at is not null
     and u.until > pg_catalog.now()
     and a.status in ('active', 'closed')
   order by 7, 1;
end
$fn$;

revoke all on function app_my_deleted_projects(pg_catalog.bytea) from public;
grant execute on function app_my_deleted_projects(pg_catalog.bytea) to qualitek_app_access;

-- 4. The functions of earlier migrations that make a project visible. "create or replace" keeps the
-- owner and the privileges.

-- 0011, not a deleted one.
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
       and p.deleted_at is null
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

-- 0011, only for a project that is not deleted.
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
                  where pm.user_id = v_user and pm.active and p.account_id = a.id
                    and p.deleted_at is null)
     and not exists (select 1 from public.account_member as m
                      where m.account_id = a.id and m.user_id = v_user
                        and m.active)
  order by 2, 1;
end
$fn$;

-- 0011, without the deleted ones.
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
   where a.status = 'active' and p.deleted_at is null
   order by 3, 1;
end
$fn$;

-- 0017: nobody has a level in a deleted project.
create or replace function app_people_level(p_user pg_catalog.uuid, p_project_id pg_catalog.uuid)
returns pg_catalog.text
language sql stable
set search_path = ''
as $fn$
  select case
           when public.app_is_account_owner(p_user, p.account_id) then 'owner'
           when exists (
             select 1
               from pg_catalog.jsonb_each(public.app_definition_roles(p.id)) as r(key, role)
               join public.project_member as pm on r.key = any (pm.role_keys)
              where pm.project_id = p.id
                and pm.account_id = p.account_id
                and pm.user_id = p_user
                and pm.active
                and r.role -> 'manage_users' = 'true'::pg_catalog.jsonb
                and r.role -> 'party_scope' = '"all"'::pg_catalog.jsonb
                and (pm.party_id is not null or not public.app_role_needs_party(r.role)))
             then 'manager'
         end
    from public.project as p
    join public.account as a on a.id = p.account_id
   where p.id = p_project_id
     and p.deleted_at is null
     and a.status = 'active'
$fn$;

-- 0020: nor may anybody change its roles.
create or replace function app_definition_editor(p_user pg_catalog.uuid, p_project_id pg_catalog.uuid)
returns pg_catalog.bool
language sql stable
set search_path = ''
as $fn$
  select exists (
    select 1
      from public.project as p
      join public.account as a on a.id = p.account_id
     where p.id = p_project_id
       and p.deleted_at is null
       and a.status = 'active'
       and (public.app_is_account_owner(p_user, p.account_id)
            or exists (
              select 1
                from pg_catalog.jsonb_each(public.app_definition_roles(p.id)) as r(key, role)
                join public.project_member as pm on r.key = any (pm.role_keys)
               where pm.project_id = p.id
                 and pm.account_id = p.account_id
                 and pm.user_id = p_user
                 and pm.active
                 and public.app_role_is_admin(r.role)
                 and (pm.party_id is not null or not public.app_role_needs_party(r.role)))))
$fn$;

-- 0023: nor install anything in it. The row is missing then, and with it the account.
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
      perform pg_catalog.pg_advisory_xact_lock(public.app_project_lock_key(p_project_id));
      perform 1 from public.project as p where p.id = p_project_id for no key update;
    end if;
    select p.account_id, a.status, m.account_role into v_account, v_status, v_role
      from public.project as p
      join public.account as a on a.id = p.account_id
      left join public.account_member as m on m.account_id = p.account_id and m.user_id = v_user
                                          and m.active
     where p.id = p_project_id and p.deleted_at is null;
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

-- 0016: 'unavailable' for the invitation of a deleted project too.
create or replace function app_invitation_state(p_invitation_id pg_catalog.uuid)
returns pg_catalog.text
language sql stable
set search_path = ''
as $fn$
  select case
           when i.accepted_at is not null then 'used'
           when i.revoked_at is not null then 'revoked'
           when i.expires_at <= pg_catalog.now() then 'expired'
           when a.status <> 'active' or p.deleted_at is not null then 'unavailable'
           when p.status <> 'active' then 'project_archived'
           else 'open'
         end
    from public.invitation as i
    join public.project as p on p.id = i.project_id
    join public.account as a on a.id = i.account_id
   where i.id = p_invitation_id
$fn$;

-- 0023: whoever used the invitation is shown into the project only while they can see it; otherwise it
-- is a used one, as its page says.
create or replace function app_invitation_accept(p_token_hash pg_catalog.bytea,
                                      p_invite_key pg_catalog.bytea, p_ip_key pg_catalog.bytea)
returns table (outcome pg_catalog.text, project_id pg_catalog.uuid,
               invitation_id pg_catalog.uuid, retry_after_seconds pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
  v_inv public.invitation%rowtype;
  v_state pg_catalog.text;
  v_retry pg_catalog.int4;
  v_member public.project_member%rowtype;
  v_level pg_catalog.text;
  v_removed pg_catalog.bool;
  v_check pg_catalog.record;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: the invitation functions require the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  perform public.auth_require_32(p_invite_key, 'p_invite_key');
  perform public.auth_require_32(p_ip_key, 'p_ip_key');

  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    outcome := 'not_authenticated';
    return next;
    return;
  end if;
  select * into v_inv from public.invitation as i
   where i.token_hash = pg_catalog.sha256(p_invite_key);
  if not found then
    v_retry := public.app_invitation_miss(p_ip_key);
    outcome := case when v_retry > 0 then 'throttled' else 'not_found' end;
    retry_after_seconds := nullif(v_retry, 0);
    return next;
    return;
  end if;
  invitation_id := v_inv.id;

  for v_pass in 1..2 loop
    if v_pass = 2 then
      perform 1 from public.account as a where a.id = v_inv.account_id for share;
      perform pg_catalog.pg_advisory_xact_lock(public.app_project_lock_key(v_inv.project_id));
      perform 1 from public.project as p where p.id = v_inv.project_id for no key update;
      perform 1 from public.invitation as i where i.id = v_inv.id for update;
    end if;
    -- The state before the row: the other request of a double click may commit in between, and the
    -- row then already says who accepted it.
    v_state := public.app_invitation_state(v_inv.id);
    select * into v_inv from public.invitation as i where i.id = v_inv.id;
    select * into v_member from public.project_member as pm
     where pm.project_id = v_inv.project_id and pm.user_id = v_user;
    outcome := case
      when v_state = 'used' and v_inv.accepted_by = v_user and v_member.active
           and public.app_can_see_project(v_user, v_inv.project_id) then 'replayed'
      when v_state in ('used', 'revoked', 'expired') then v_state
      when not exists (select 1 from public.app_user as u
                        where u.id = v_user
                          and pg_catalog.lower(u.email) = pg_catalog.lower(v_inv.email))
        then 'email_mismatch'
      else nullif(v_state, 'open')
    end;
    if outcome is not null then
      project_id := case when outcome = 'replayed' then v_inv.project_id end;
      return next;
      return;
    end if;
  end loop;

  v_level := public.app_people_level(p_user => v_inv.created_by, p_project_id => v_inv.project_id);
  v_removed := public.app_person_is_removed(p_user => v_user, p_account => v_inv.account_id);
  select * into v_check
    from public.app_role_check(p_project_id => v_inv.project_id, p_role_keys => v_inv.role_keys,
                               p_party_id => v_inv.party_id, p_level => v_level,
                               p_party_required => true);
  if v_level is null
     or v_check.outcome <> 'ok'
     or (v_member.id is not null
         and public.app_member_touchable(p_actor => v_inv.created_by, p_level => v_level,
                                         p_project_id => v_inv.project_id, p_user => v_user)
             <> 'ok')
     or (v_removed and v_level <> 'owner') then
    outcome := 'outdated';
    return next;
    return;
  end if;

  project_id := v_inv.project_id;
  if v_member.active then
    outcome := 'already_member';
    return next;
    return;
  end if;
  insert into public.project_member as pm (account_id, project_id, user_id, role_keys, party_id,
                                           active, activated_at, created_by)
  values (v_inv.account_id, v_inv.project_id, v_user, v_check.role_keys, v_inv.party_id, true,
          pg_catalog.now(), v_inv.created_by)
  on conflict on constraint project_member_project_id_user_id_key do update
     set role_keys = excluded.role_keys, party_id = excluded.party_id, active = true,
         activated_at = excluded.activated_at;
  if v_removed then
    insert into public.account_member_event (account_id, user_id, action, created_by)
    values (v_inv.account_id, v_user, 'person_restored', v_inv.created_by);
  end if;

  update public.invitation as i set accepted_at = pg_catalog.now(), accepted_by = v_user
   where i.id = v_inv.id;
  perform public.app_people_log(
    p_project_id => v_inv.project_id, p_actor => v_user,
    p_source_ref => 'invitation:' || v_inv.id, p_action => 'invitation_accepted',
    p_before => case when v_member.id is not null then
                  pg_catalog.jsonb_build_object('role_keys', v_member.role_keys,
                                                'party_id', v_member.party_id,
                                                'active', v_member.active) end,
    p_after => pg_catalog.jsonb_build_object('role_keys', v_check.role_keys,
                                             'party_id', v_inv.party_id, 'active', true),
    p_event_id => null);

  outcome := 'accepted';
  return next;
end
$fn$;

-- 0015: the project the person works in must not be a deleted one.
create or replace function app_account_owner_add(p_token_hash pg_catalog.bytea,
                                                 p_account_id pg_catalog.uuid,
                                                 p_user_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_outcome pg_catalog.text;
  v_user pg_catalog.uuid;
  v_status pg_catalog.text;
begin
  if p_user_id is null then
    raise exception 'app: invalid argument p_user_id' using errcode = 'QK010';
  end if;
  select o.outcome, o.user_id, o.account_status into v_outcome, v_user, v_status
    from public.app_account_owner_lock(p_token_hash, p_account_id) as o;
  if v_outcome <> 'owner' then
    return query select v_outcome;
    return;
  end if;
  if v_status <> 'active' then
    return query select 'account_inactive'::pg_catalog.text;
    return;
  end if;

  if public.app_is_account_owner(p_user_id, p_account_id) then
    return query select 'added'::pg_catalog.text;
    return;
  end if;
  if public.app_person_is_removed(p_user => p_user_id, p_account => p_account_id)
     or not exists (select 1 from public.project_member as pm
                      join public.project as p on p.id = pm.project_id
                     where pm.account_id = p_account_id
                       and pm.user_id = p_user_id
                       and pm.active
                       and p.deleted_at is null) then
    return query select 'person_not_found'::pg_catalog.text;
    return;
  end if;

  insert into public.account_member (account_id, user_id, account_role, created_by)
  values (p_account_id, p_user_id, 'owner', v_user)
  on conflict (account_id, user_id) do update
     set account_role = 'owner', active = true, ended_at = null, ended_by = null;
  insert into public.account_member_event (account_id, user_id, action, created_by)
  values (p_account_id, p_user_id, 'owner_added', v_user);

  return query select 'added'::pg_catalog.text;
end
$fn$;

-- 0020. A deleted project stays in the list, marked: taking a person out of the account ends their
-- membership there too, and what is ended must be shown. It makes nobody active, and nobody is
-- missed as its manager.
create or replace function app_account_people(p_token_hash pg_catalog.bytea,
                                              p_account_id pg_catalog.uuid)
returns table (user_id pg_catalog.uuid, display_name pg_catalog.text, email pg_catalog.text,
               is_owner pg_catalog.bool, active pg_catalog.bool, person_removed pg_catalog.bool,
               open_invitations pg_catalog.int4, projects pg_catalog.jsonb)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_account_id is null then
    raise exception 'app: invalid argument p_account_id' using errcode = 'QK010';
  end if;
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null
     or not public.app_is_account_owner(p_user => v_user, p_account => p_account_id) then
    return;
  end if;

  return query
  -- Each definition is read once, not once per member. admin_alone: what works without a party.
  with places as materialized (
    select p.id, p.name, p.deleted_at is not null as deleted, d.labels, d.admin, d.admin_alone
      from public.project as p
     cross join lateral (
       select pg_catalog.jsonb_object_agg(r.key, r.role -> 'label') as labels,
              pg_catalog.array_agg(r.key) filter (where public.app_role_is_admin(r.role)) as admin,
              pg_catalog.array_agg(r.key) filter (
                where public.app_role_is_admin(r.role)
                  and not public.app_role_needs_party(r.role)) as admin_alone
         from pg_catalog.jsonb_each(public.app_definition_roles(p.id)) as r(key, role)) as d
     where p.account_id = p_account_id
  ), members as materialized (
    select pm.user_id, pm.project_id, pm.role_keys, pm.party_id, pm.active, pl.name, pl.labels,
           pl.deleted,
           pm.active and not pl.deleted
             and coalesce(pm.role_keys && case when pm.party_id is null then pl.admin_alone
                                               else pl.admin end, false) as manages
      from places as pl
      join public.project_member as pm on pm.project_id = pl.id
  ), managers as (
    select m.project_id, pg_catalog.count(*) as total from members as m
     where m.manages group by m.project_id
  ), memberships as (
    select m.user_id, pg_catalog.bool_or(m.active and not m.deleted) as active,
           pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', m.project_id,
             'name', m.name,
             'active', m.active,
             'deleted', m.deleted,
             'party', case when pt.id is not null then pg_catalog.jsonb_build_object(
                        'id', pt.id, 'name', pt.name, 'kind', pt.kind) end,
             'roles', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'key', k.key, 'label', m.labels -> k.key) order by k.at), '[]')
                         from pg_catalog.unnest(m.role_keys) with ordinality as k(key, at)),
             'sole_manager', m.manages and g.total = 1) order by m.name, m.project_id) as list
      from members as m
      left join managers as g on g.project_id = m.project_id
      left join public.party as pt on pt.id = m.party_id and pt.project_id = m.project_id
     group by m.user_id
  ), people as materialized (
    select am.user_id from public.account_member as am where am.account_id = p_account_id
    union
    select m.user_id from memberships as m
  ), invitations as materialized (
    select i.invitation_id, i.email, i.sender_id
      from public.app_account_open_invitations(p_account_id) as i
  ), waiting as (
    select w.user_id, pg_catalog.count(*) as total
      from (select u.id, i.invitation_id
              from people as pe
              join public.app_user as u on u.id = pe.user_id
              join invitations as i on i.email = pg_catalog.lower(u.email)
            union
            select i.sender_id, i.invitation_id from invitations as i) as w(user_id, invitation_id)
     group by w.user_id
  )
  select u.id, u.display_name, u.email, o.is_owner, o.is_owner or coalesce(m.active, false),
         public.app_person_is_removed(p_user => u.id, p_account => p_account_id),
         coalesce(w.total, 0)::pg_catalog.int4, coalesce(m.list, '[]')
    from people as pe
    join public.app_user as u on u.id = pe.user_id
   cross join lateral (
     select public.app_is_account_owner(p_user => u.id, p_account => p_account_id)
       as is_owner offset 0) as o
    left join memberships as m on m.user_id = u.id
    left join waiting as w on w.user_id = u.id
   order by 2, 1;
end
$fn$;

-- 5. 0027. A deleted project counts in no cap, holds no code, and asking again with its id is a
-- 'conflict'. So that deleting and opening does not pile projects up, an account that deleted as many
-- as its cap, but at least 20, and can still open them again gets 'trash_full' and the seconds until
-- there is room; a project past that time is not counted, whether or not it is gone. The result has
-- one column more, which "create or replace" cannot add: the privileges are given again.
drop function app_project_create(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text, pg_catalog.text);

create function app_project_create(
  p_token_hash pg_catalog.bytea,
  p_project_id pg_catalog.uuid,
  p_account_id pg_catalog.uuid,
  p_name pg_catalog.text,
  p_code pg_catalog.text,
  p_timezone pg_catalog.text
) returns table (outcome pg_catalog.text, project_id pg_catalog.uuid, name pg_catalog.text,
                 code pg_catalog.text, timezone pg_catalog.text, status pg_catalog.text,
                 created_at pg_catalog.timestamptz, retry_after_seconds pg_catalog.int4)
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
  v_deleted pg_catalog.timestamptz;
  v_until pg_catalog.timestamptz;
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
      null::pg_catalog.timestamptz, null::pg_catalog.int4;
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
        null::pg_catalog.text, null::pg_catalog.timestamptz, null::pg_catalog.int4;
      return;
    end if;
    if v_role <> 'owner' then
      return query select 'forbidden'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
        null::pg_catalog.text, null::pg_catalog.timestamptz, null::pg_catalog.int4;
      return;
    end if;
  end loop;

  select p.account_id, p.created_by, p.name, p.code, p.timezone, p.status, p.created_at,
         p.deleted_at
    into v_account, v_by, v_stored, v_code, v_zone, v_status, v_at, v_deleted
    from public.project as p where p.id = p_project_id;
  if found then
    if v_account = p_account_id and v_by = v_user and v_deleted is null then
      return query select 'replayed'::pg_catalog.text, p_project_id, v_stored, v_code, v_zone,
        v_status, v_at, null::pg_catalog.int4;
    else
      return query select 'conflict'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
        null::pg_catalog.text, null::pg_catalog.timestamptz, null::pg_catalog.int4;
    end if;
    return;
  end if;

  if (select pg_catalog.count(*) from public.project as p
       where p.account_id = p_account_id and p.deleted_at is null)
     >= public.app_project_cap(p_account_id) then
    return query select 'limit_reached'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz, null::pg_catalog.int4;
    return;
  end if;

  -- Counted from the newest: when the one that fills the cap can no longer be opened again, there is
  -- room for a new project.
  select u.until into v_until
    from public.project as p
   cross join lateral (select public.app_project_restore_until(p.deleted_at) as until) as u
   where p.account_id = p_account_id and u.until > pg_catalog.now()
   order by u.until desc
  offset greatest(20, public.app_project_cap(p_account_id)) - 1
   limit 1;
  if found then
    return query select 'trash_full'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz,
      pg_catalog.ceil(extract(epoch from v_until - pg_catalog.now()))::pg_catalog.int4;
    return;
  end if;

  if p_code is not null and exists (select 1 from public.project as p
                                     where p.account_id = p_account_id and p.code = p_code
                                       and p.deleted_at is null) then
    return query select 'code_taken'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz, null::pg_catalog.int4;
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
           null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.timestamptz,
           null::pg_catalog.int4;
    return;
  end if;

  insert into public.project_member (account_id, project_id, user_id, role_keys, party_id,
                                     active, created_by)
  values (p_account_id, v_id, v_user, '{}'::pg_catalog.text[], null, true, v_user);

  return query select 'created'::pg_catalog.text, v_id, v_stored, v_code, v_zone, v_status, v_at,
    null::pg_catalog.int4;
end
$fn$;

revoke all on function app_project_create(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text, pg_catalog.text) from public;
grant execute on function app_project_create(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text, pg_catalog.text) to qualitek_app_access;
