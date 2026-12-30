-- Closing a company account and opening it again (decision 0026 §6, part S-2a). An owner closes an
-- account that has no project left by writing its name; for 720 hours an owner can open it again.
-- Nothing but the account's own row changes: the memberships and account_member_event stay as they
-- are, so whoever may open it again is known and the rule of the last owner (QK014) never comes in.
-- A deleted project is no hindrance; its own 720 hours go on beside those of the account.
--
-- Nothing is written in a closed account. The functions that work in a project ask for an active
-- account already; the two that take a person out of the account did not, and do now (part 4).
--
-- Order: this migration first, then the server; the server before this one runs with it (it answers
-- 500 for 'closed_full' and for 'account_inactive' of part 4, which nobody meets before an account
-- is closed). The functions follow the rules at the top of 0008.

-- 1. The row. closed_at and closed_by are written by the two functions of part 3 only: the
-- application has no right to update account. A closed account without them is one we closed by hand:
-- its owners neither see it nor open it again.
alter table account
  add column closed_at timestamptz,
  add column closed_by uuid references app_user (id),
  add constraint account_closed_check
    check ((closed_at is null) = (closed_by is null) and (closed_at is null or status = 'closed'));

-- 2. Helpers, closed to the application.

-- Until when an account closed at this moment can be opened again: 30 days of 24 hours. The number is
-- written here and nowhere else; the list, opening again and the cap on closed accounts ask this.
create function app_account_reopen_until(p_closed_at pg_catalog.timestamptz)
returns pg_catalog.timestamptz
language sql stable
set search_path = ''
as $fn$
  select p_closed_at + '720 hours'::pg_catalog.interval
$fn$;

revoke all on function app_account_reopen_until(pg_catalog.timestamptz) from public;

-- Whether the person has created as many accounts as they may. One its owner closed does not count; one
-- we closed by hand still does, or whoever we shut out could start again. Takes no lock, nor does the
-- next one: the caller that writes holds the person's row.
create function app_account_cap_reached(p_user pg_catalog.uuid)
returns pg_catalog.bool
language sql stable
set search_path = ''
as $fn$
  select (select pg_catalog.count(*) from public.account as a
           where a.created_by = p_user and a.closed_at is null) >= public.app_account_cap(p_user)
$fn$;

revoke all on function app_account_cap_reached(pg_catalog.uuid) from public;

-- Why the person may not create an account now, or null. closed_full: five of those they created were
-- closed within the last 720 hours, so opening and closing in turns leaves no heap.
create function app_account_create_refusal(p_user pg_catalog.uuid)
returns pg_catalog.text
language sql stable
set search_path = ''
as $fn$
  select case
    when public.app_account_cap_reached(p_user) then 'limit_reached'
    when (select pg_catalog.count(*) from public.account as a
           where a.created_by = p_user
             and public.app_account_reopen_until(a.closed_at) > pg_catalog.now()) >= 5
      then 'closed_full'
  end
$fn$;

revoke all on function app_account_create_refusal(pg_catalog.uuid) from public;

-- 3. Closing, opening again and the list.

-- Closes an account: any owner of it, who writes its name (app_name_as_read), once no project is left
-- in it. An archived one and the demo project count as left, a deleted one does not. Ownership and the
-- projects are asked under the lock on the account row, which every path that opens a project or opens
-- one again takes too. Asked again for a closed account it answers the same and writes nothing: who
-- closed it, and when, stay. reopen_until and changed with 'closed' only.
create function app_account_close(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                  p_name pg_catalog.text)
returns table (outcome pg_catalog.text, reopen_until pg_catalog.timestamptz,
               changed pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_account public.account%rowtype;
begin
  if p_name is null then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_account_owner_lock(p_token_hash, p_account_id);
  if v_at.outcome = 'owner' then
    select * into v_account from public.account as a where a.id = p_account_id;
  end if;
  outcome := case
    when v_at.outcome <> 'owner' then v_at.outcome
    when v_account.status <> 'active' and v_account.closed_at is null then 'account_inactive'
    when exists (select 1 from public.project as p
                  where p.account_id = p_account_id and p.deleted_at is null) then 'projects_left'
    when public.app_name_as_read(p_name) <> public.app_name_as_read(v_account.name)
      then 'name_mismatch'
  end;
  if outcome is not null then
    return next;
    return;
  end if;

  if v_account.closed_at is null then
    update public.account as a
       set status = 'closed', closed_at = pg_catalog.now(), closed_by = v_at.user_id
     where a.id = p_account_id;
  end if;
  return query
  select 'closed'::pg_catalog.text, public.app_account_reopen_until(a.closed_at),
         v_account.closed_at is null
    from public.account as a where a.id = p_account_id;
end
$fn$;

revoke all on function app_account_close(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text)
  from public;
grant execute on function app_account_close(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text)
  to qualitek_app_access;

-- Opens a closed account again: any owner of it, until app_account_reopen_until ('expired' from that
-- moment on), while whoever CREATED it has room for one more. 'limit_reached' when that is the caller,
-- 'creator_limit_reached' when it is somebody else, who alone can make room. An account without a
-- creator is in nobody's cap. For an open account it answers 'reopened' and writes nothing: changed is
-- false. Deleted projects do not come back with it.
--
-- The order of the locks is the one of app_account_create: the creator's row, then the account. The
-- creator's row is somebody else's, so ownership is asked before it: nobody but an owner holds it.
create function app_account_reopen(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, changed pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
  v_creator pg_catalog.uuid;
  v_at pg_catalog.record;
  v_closed_at pg_catalog.timestamptz;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: app_account_reopen requires the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_account_id is null then
    raise exception 'app: invalid argument p_account_id' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  outcome := case
    when v_user is null then 'not_authenticated'
    when public.app_is_account_owner(v_user, p_account_id) then null
    when exists (select 1 from public.account_member as m
                  where m.account_id = p_account_id and m.user_id = v_user and m.active)
      then 'forbidden'
    else 'not_found'
  end;
  if outcome is not null then
    return next;
    return;
  end if;

  select a.created_by into v_creator from public.account as a where a.id = p_account_id;
  perform 1 from public.app_user as u where u.id = v_creator for no key update;
  -- Asks for the owner again, under the lock on the account.
  select * into v_at from public.app_account_owner_lock(p_token_hash, p_account_id);
  select a.closed_at into v_closed_at from public.account as a where a.id = p_account_id;
  outcome := case
    when v_at.outcome <> 'owner' then v_at.outcome
    when v_at.account_status = 'active' then 'reopened'
    when v_closed_at is null then 'account_inactive'
    when public.app_account_reopen_until(v_closed_at) <= pg_catalog.now() then 'expired'
    when v_creator is not null and public.app_account_cap_reached(v_creator)
      then case when v_creator = v_user then 'limit_reached' else 'creator_limit_reached' end
  end;
  if outcome is not null then
    changed := case when outcome = 'reopened' then false end;
    return next;
    return;
  end if;

  update public.account as a set status = 'active', closed_at = null, closed_by = null
   where a.id = p_account_id;
  return query select 'reopened'::pg_catalog.text, true;
end
$fn$;

revoke all on function app_account_reopen(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_account_reopen(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;

-- The closed accounts the session's user can still open again: those they own. Whoever is not an owner
-- is told nothing, and after 720 hours nobody is. The one that goes first comes first.
create function app_my_closed_accounts(p_token_hash pg_catalog.bytea)
returns table (account_id pg_catalog.uuid, name pg_catalog.text,
               reopen_until pg_catalog.timestamptz)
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
  select a.id, a.name, u.until
    from public.account_member as m
    join public.account as a on a.id = m.account_id
   cross join lateral (select public.app_account_reopen_until(a.closed_at) as until) as u
   where m.user_id = v_user and m.account_role = 'owner' and m.active
     and u.until > pg_catalog.now()
   order by 3, 1;
end
$fn$;

revoke all on function app_my_closed_accounts(pg_catalog.bytea) from public;
grant execute on function app_my_closed_accounts(pg_catalog.bytea) to qualitek_app_access;

-- 4. The functions of earlier migrations. "create or replace" keeps the owner and the privileges.

-- 0028, without the closed accounts.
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
   where m.user_id = v_user and m.active and a.status <> 'closed'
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

-- 0027, with the cap asked in one place. closed_full is not asked here: the page explains a false as the
-- cap, so that refusal is left to app_account_create, which names it.
create or replace function app_account_can_create(p_token_hash pg_catalog.bytea)
returns pg_catalog.bool
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return false;
  end if;
  return not public.app_account_cap_reached(v_user);
end
$fn$;

-- 0027, with both caps asked in one place, under the lock on the person's row. The id of a closed
-- account is a 'conflict', as the id of a deleted project is: 'replayed' would hand it over as open.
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
  v_refusal pg_catalog.text;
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
    if v_by = v_user and v_status <> 'closed'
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

  v_refusal := public.app_account_create_refusal(v_user);
  if v_refusal is not null then
    return query select v_refusal, null::pg_catalog.uuid,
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

-- 0012 and 0023: in a closed account nobody is taken out, whoever closed it. In a suspended one people
-- still are.
create or replace function app_account_owner_remove(p_token_hash pg_catalog.bytea,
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
  if v_status = 'closed' then
    return query select 'account_inactive'::pg_catalog.text;
    return;
  end if;

  if not public.app_is_account_owner(p_user_id, p_account_id) then
    return query select 'person_not_found'::pg_catalog.text;
    return;
  end if;
  if not exists (select 1 from public.account_member as m
                  where m.account_id = p_account_id
                    and m.user_id <> p_user_id
                    and m.account_role = 'owner'
                    and m.active) then
    return query select 'last_owner'::pg_catalog.text;
    return;
  end if;

  update public.account_member as m
     set active = false, ended_at = pg_catalog.now(), ended_by = v_user
   where m.account_id = p_account_id and m.user_id = p_user_id;
  insert into public.account_member_event (account_id, user_id, action, created_by)
  values (p_account_id, p_user_id, 'owner_removed', v_user);

  return query select 'removed'::pg_catalog.text;
end
$fn$;

create or replace function app_account_person_remove(p_token_hash pg_catalog.bytea,
                                          p_account_id pg_catalog.uuid,
                                          p_user_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, projects pg_catalog.int4, invitations pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_email pg_catalog.text;
  v_is_owner pg_catalog.bool;
  v_affected pg_catalog.uuid[];
  v_event pg_catalog.uuid;
  v_row pg_catalog.record;
  v_projects pg_catalog.int4 := 0;
  v_invitations pg_catalog.int4;
begin
  if p_user_id is null then
    raise exception 'app: invalid argument p_user_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_account_owner_lock(p_token_hash, p_account_id);
  if v_at.outcome <> 'owner' then
    return query select v_at.outcome, null::pg_catalog.int4, null::pg_catalog.int4;
    return;
  end if;
  if v_at.account_status = 'closed' then
    return query select 'account_inactive'::pg_catalog.text, null::pg_catalog.int4,
      null::pg_catalog.int4;
    return;
  end if;

  if not exists (select 1 from public.account_member as m
                  where m.account_id = p_account_id and m.user_id = p_user_id)
     and not exists (select 1 from public.project as p
                       join public.project_member as pm on pm.project_id = p.id
                      where p.account_id = p_account_id and pm.user_id = p_user_id) then
    return query select 'person_not_found'::pg_catalog.text, null::pg_catalog.int4,
      null::pg_catalog.int4;
    return;
  end if;
  v_is_owner := public.app_is_account_owner(p_user => p_user_id, p_account => p_account_id);
  if v_is_owner and not exists (select 1 from public.account_member as m
                                 where m.account_id = p_account_id
                                   and m.user_id <> p_user_id
                                   and m.account_role = 'owner'
                                   and m.active) then
    return query select 'last_owner'::pg_catalog.text, null::pg_catalog.int4,
      null::pg_catalog.int4;
    return;
  end if;

  select u.email into v_email from public.app_user as u where u.id = p_user_id;
  select coalesce(pg_catalog.array_agg(a.id), '{}') into v_affected
    from (select pm.project_id
            from public.project_member as pm
           where pm.account_id = p_account_id and pm.user_id = p_user_id and pm.active
          union
          select i.project_id
            from public.app_account_open_invitations(p_account_id) as i
           where i.email = pg_catalog.lower(v_email) or i.sender_id = p_user_id) as a(id);
  perform pg_catalog.pg_advisory_xact_lock(k.key)
     from (select distinct public.app_project_lock_key(a.id) as key
             from pg_catalog.unnest(v_affected) as a(id)
            order by 1) as k;
  perform 1 from public.project as p where p.id = any (v_affected) order by p.id for no key update;

  update public.account_member as m
     set active = false, ended_at = pg_catalog.now(), ended_by = v_at.user_id
   where m.account_id = p_account_id and m.user_id = p_user_id and m.active;
  if not found and pg_catalog.cardinality(v_affected) = 0
     and public.app_person_is_removed(p_user => p_user_id, p_account => p_account_id) then
    return query select 'removed'::pg_catalog.text, 0, 0;
    return;
  end if;
  if v_is_owner then
    insert into public.account_member_event (account_id, user_id, action, created_by)
    values (p_account_id, p_user_id, 'owner_removed', v_at.user_id);
  end if;
  insert into public.account_member_event as e (account_id, user_id, action, created_by)
  values (p_account_id, p_user_id, 'person_removed', v_at.user_id)
  returning e.id into v_event;

  for v_row in
    update public.project_member as pm set active = false
     where pm.account_id = p_account_id and pm.user_id = p_user_id and pm.active
    returning pm.id, pm.project_id, pm.role_keys, pm.party_id
  loop
    perform public.app_people_log(
      v_row.project_id, v_at.user_id, 'project_member:' || v_row.id, 'person_removed',
      public.app_member_detail(v_row.role_keys, v_row.party_id, true),
      public.app_member_detail(v_row.role_keys, v_row.party_id, false), v_event);
    v_projects := v_projects + 1;
  end loop;
  v_invitations := public.app_invitations_withdraw(
    p_project_ids => v_affected, p_email => v_email, p_sender => p_user_id,
    p_actor => v_at.user_id, p_event_id => v_event);

  return query select 'removed'::pg_catalog.text, v_projects, v_invitations;
end
$fn$;
