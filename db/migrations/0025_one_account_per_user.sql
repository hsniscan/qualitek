-- One company account per person (decision 0017 §8, İş 2-1): the cap on the accounts one user
-- creates goes from 3 (0010) to 1, and the number is written in one place.
--
-- What is counted stays the same: the accounts the person created (account.created_by), whatever
-- their status and whether or not they are still in them. Being made an owner of somebody else's
-- account is not counted. The cap is read only when a new row is about to be created, so a person
-- with more accounts than the cap keeps and uses all of them, and repeating the request for one of
-- them still answers 'replayed'. No row is touched here.
--
-- Order: this migration first, then the server. The server before this one runs with it; the new
-- server without it answers 500 to the project list of everybody.
--
-- The functions follow the rules at the top of 0008.

-- The cap itself. Nobody but the owner's functions may run it: the page asks whether an account can
-- be created, never how many. A right per person (açık kararlar 19 and 50) takes its place later.
create function app_account_cap()
returns pg_catalog.int4
language sql immutable parallel safe
set search_path = ''
as $fn$
  select 1
$fn$;

revoke all on function app_account_cap() from public;

-- Whether the person of the session could create an account now, for the page only: it takes no
-- lock and promises nothing, app_account_create decides again under its lock. False for an invalid
-- session. It counts what app_account_create counts; db/tests/accounts-cap.test.ts holds the two
-- against each other.
create function app_account_can_create(p_token_hash pg_catalog.bytea)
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
  return (select pg_catalog.count(*) from public.account as a where a.created_by = v_user)
    < public.app_account_cap();
end
$fn$;

revoke all on function app_account_can_create(pg_catalog.bytea) from public;
grant execute on function app_account_can_create(pg_catalog.bytea) to qualitek_app_access;

-- 0011, with only the number changed: a repeated request is a replay only for a creator who is
-- still an active member. (The text in 0010 is older and does not ask for active.) "create or
-- replace" keeps the owner and the privileges.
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

  if (select pg_catalog.count(*) from public.account as a where a.created_by = v_user)
     >= public.app_account_cap() then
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
