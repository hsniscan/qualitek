-- Owners add and remove owners, and see what happened (decision 0013 §8, §9, §10; İş 3d-1). The
-- columns, the history table and the guard of the last owner are in 0011.
--
-- The functions follow the rules at the top of 0008: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, invalid arguments raise QK010 naming the
-- argument, writers raise QK012 outside READ COMMITTED. They run as the owner, who bypasses row
-- level security, so every query filters by the account and by the user found from the session
-- token hash. p_user_id is the person acted on, never the person acting.

-- Whether the person is an active owner of the account. Says nothing about the account's status:
-- every caller looks at that itself. Not callable by the application.
create function app_is_account_owner(p_user pg_catalog.uuid, p_account pg_catalog.uuid)
returns pg_catalog.bool
language sql stable
set search_path = ''
as $fn$
  select exists (select 1 from public.account_member as m
                  where m.account_id = p_account
                    and m.user_id = p_user
                    and m.account_role = 'owner'
                    and m.active)
$fn$;

revoke all on function app_is_account_owner(pg_catalog.uuid, pg_catalog.uuid) from public;

-- The check and the lock the two functions below share; not callable by the application. outcome
-- is 'owner' when the session's user is an active owner of the account, with the user and the
-- account's status; otherwise the answer to give, alone: 'not_found' for "no such account" and
-- "not an active member of it" alike, 'forbidden' for a member who is not an owner.
--
-- Twice, as in app_project_create: first without a lock, so a caller refused there locks nothing
-- and waits for nothing; then under the lock on the account row, so an owner removed while this
-- call waited neither adds nor removes anybody. The status is read under the lock.
create function app_account_owner_lock(p_token_hash pg_catalog.bytea,
                                       p_account_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, user_id pg_catalog.uuid, account_status pg_catalog.text)
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: the account ownership functions require the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_account_id is null then
    raise exception 'app: invalid argument p_account_id' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return query select 'not_authenticated'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text;
    return;
  end if;

  for v_pass in 1..2 loop
    if v_pass = 2 then
      perform 1 from public.account as a where a.id = p_account_id for no key update;
    end if;
    if not public.app_is_account_owner(v_user, p_account_id) then
      return query
      select case when exists (select 1 from public.account_member as m
                                where m.account_id = p_account_id and m.user_id = v_user
                                  and m.active)
                  then 'forbidden' else 'not_found' end::pg_catalog.text,
             null::pg_catalog.uuid, null::pg_catalog.text;
      return;
    end if;
  end loop;

  return query
  select 'owner'::pg_catalog.text, v_user, a.status
    from public.account as a where a.id = p_account_id;
end
$fn$;

revoke all on function app_account_owner_lock(pg_catalog.bytea, pg_catalog.uuid) from public;

-- Makes a person an owner of the account (decision 0013 §8). Only an owner may, and only while
-- the account is active ('account_inactive'). The person must be an active member of one of the
-- account's projects; anyone else is 'person_not_found', registered or not. A membership row they
-- already have, ended or with another role, becomes this ownership; otherwise a row is added.
-- Somebody who is an owner already is 'added' again, and nothing is written.
create function app_account_owner_add(p_token_hash pg_catalog.bytea,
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
  if not exists (select 1 from public.project_member as pm
                  where pm.account_id = p_account_id
                    and pm.user_id = p_user_id
                    and pm.active) then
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

revoke all on function app_account_owner_add(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;
grant execute on function app_account_owner_add(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  to qualitek_app_access;

-- Ends a person's ownership of the account, the caller's own too (decision 0013 §8). Their
-- project memberships stay. Only an owner may, whatever the account's status: this only takes
-- access away. 'person_not_found' when the person is not an active owner, so also when the same
-- call is repeated; 'last_owner' when there is no other one, counted under the lock.
create function app_account_owner_remove(p_token_hash pg_catalog.bytea,
                                         p_account_id pg_catalog.uuid,
                                         p_user_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_outcome pg_catalog.text;
  v_user pg_catalog.uuid;
begin
  if p_user_id is null then
    raise exception 'app: invalid argument p_user_id' using errcode = 'QK010';
  end if;
  select o.outcome, o.user_id into v_outcome, v_user
    from public.app_account_owner_lock(p_token_hash, p_account_id) as o;
  if v_outcome <> 'owner' then
    return query select v_outcome;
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

revoke all on function app_account_owner_remove(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;
grant execute on function app_account_owner_remove(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) to qualitek_app_access;

-- The account's last 50 membership events, newest first: who (actor), whom (user), when, what.
-- Only for an active owner, whatever the account's status; no row for anyone else, as for an
-- account that does not exist or an invalid session. Names and ids, no e-mail address. seq is not
-- returned: it counts the events of every account.
create function app_account_events(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid)
returns table (event_id pg_catalog.uuid, action pg_catalog.text,
               created_at pg_catalog.timestamptz, user_id pg_catalog.uuid,
               user_name pg_catalog.text, actor_id pg_catalog.uuid, actor_name pg_catalog.text)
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
  if v_user is null or not public.app_is_account_owner(v_user, p_account_id) then
    return;
  end if;
  return query
  select e.id, e.action, e.created_at, e.user_id, u.display_name, e.created_by, a.display_name
    from public.account_member_event as e
    join public.app_user as u on u.id = e.user_id
    join public.app_user as a on a.id = e.created_by
   where e.account_id = p_account_id
   order by e.seq desc
   limit 50;
end
$fn$;

revoke all on function app_account_events(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_account_events(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;
