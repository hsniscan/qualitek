-- Invitations to a project: opening, withdrawing, listing, looking at one from the link, accepting
-- it (decision 0013 §2, §3, §5, §9, §10, §11; İş 3d-2c). The tables are in 0013, the helpers about
-- levels, roles, locks and operations in 0014.
--
-- The functions follow the rules at the top of 0008: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, invalid arguments raise QK010 naming the
-- argument, writers raise QK012 outside READ COMMITTED. They run as the owner, who bypasses row
-- level security, so every query filters by the project, by the person found from the session token
-- hash, or by the one invitation found from the key.
--
-- The key. The link carries 32 random bytes that never reach the database. The server sends their
-- SHA-256, h1, to look at an invitation or to accept it (p_invite_key); the table keeps sha256(h1),
-- which is what opening one is given (p_invite_token_hash). The two functions that take h1 hash it
-- themselves, so a value read from the table is no key.

-- 1. Helpers, closed to the application.

-- What an invitation is good for now: 'used', 'revoked' or 'expired' (closed or too old, in this
-- order), 'unavailable' while the company account is not active, 'project_archived', else 'open'.
-- The page of the link and the acceptance both ask this, so they never disagree. Null when there is
-- no such invitation. "Expired" includes the very moment of expires_at.
create function app_invitation_state(p_invitation_id pg_catalog.uuid)
returns pg_catalog.text
language sql stable
set search_path = ''
as $fn$
  select case
           when i.accepted_at is not null then 'used'
           when i.revoked_at is not null then 'revoked'
           when i.expires_at <= pg_catalog.now() then 'expired'
           when a.status <> 'active' then 'unavailable'
           when p.status <> 'active' then 'project_archived'
           else 'open'
         end
    from public.invitation as i
    join public.project as p on p.id = i.project_id
    join public.account as a on a.id = i.account_id
   where i.id = p_invitation_id
$fn$;

revoke all on function app_invitation_state(pg_catalog.uuid) from public;

-- Counts one key that opens nothing against the client address (invite_miss, 30 in 15 minutes) and
-- returns the seconds to wait, 0 within the limit. Asked only after the search found nothing: an
-- invitation that exists is answered however many bad links the same office sent (decision 0013
-- §5). The count stays only if the caller's transaction is committed, so the two functions that use
-- it return their refusal and never raise it.
create function app_invitation_miss(p_ip_key pg_catalog.bytea)
returns pg_catalog.int4
language plpgsql volatile
set search_path = ''
as $fn$
declare
  c_window constant pg_catalog.interval := '15 minutes';
  c_limit constant pg_catalog.int4 := 30;
  v_key pg_catalog.bytea := public.auth_throttle_key('invite_miss', p_ip_key);
begin
  if public.auth_throttle_bump(v_key, c_window) <= c_limit then
    return 0;
  end if;
  return public.auth_throttle_retry(v_key, c_window, c_limit);
end
$fn$;

revoke all on function app_invitation_miss(pg_catalog.bytea) from public;

-- 2. For those who manage the people of a project.

-- Opens an invitation: an address, 1 to 10 roles and a party, usable for seven days. The id is made
-- by the client, once per form. replaced says whether an earlier invitation to the address was
-- withdrawn for this one; it is null for every other answer than 'created'. In this order:
--   replayed, conflict  the id is known: the same person repeats the same invitation (address in
--                       any letters, roles in any order) while it is usable; anything else
--   project_archived, setup_pending
--   the answers of app_role_check; a party is always required
--   already_member      the address belongs to an active member of this project
--   person_removed, forbidden, role_not_allowed
--                       for a manager: the address belongs to a former member of this project whom
--                       an owner took out of the company, or whom a manager may not touch; or a
--                       usable invitation with a restricted role waits for the address
--   limit_reached       100 invitations of this project in 24 hours, withdrawn ones included, or
--                       500 active members and usable invitations (the one replaced not counted)
--
-- Nothing in the answer says whether the address is registered: the person is looked for only among
-- the members of this project, whom the caller sees in the list anyway, by one query that is the
-- same for every address. Somebody who was taken out of the company and never was in this project is
-- invited like anybody else, and is refused when they accept.
create function app_invitation_create(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                      p_invitation_id pg_catalog.uuid, p_email pg_catalog.text,
                                      p_role_keys pg_catalog.text[], p_party_id pg_catalog.uuid,
                                      p_invite_token_hash pg_catalog.bytea)
returns table (outcome pg_catalog.text, replaced pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_email pg_catalog.text := pg_catalog.btrim(p_email);
  v_at pg_catalog.record;
  v_known public.invitation%rowtype;
  v_check pg_catalog.record;
  v_member public.project_member%rowtype;
  v_problem pg_catalog.text;
  v_constraint pg_catalog.text;
begin
  if p_invitation_id is null then
    raise exception 'app: invalid argument p_invitation_id' using errcode = 'QK010';
  end if;
  if not public.auth_email_ok(p_email) then
    raise exception 'app: invalid argument p_email' using errcode = 'QK010';
  end if;
  perform public.auth_require_32(p_invite_token_hash, 'p_invite_token_hash');
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    outcome := v_at.outcome;
    return next;
    return;
  end if;

  select * into v_known from public.invitation as i where i.id = p_invitation_id;
  if found then
    outcome := case
      when v_known.project_id = p_project_id
           and v_known.created_by = v_at.user_id
           and pg_catalog.lower(v_known.email) = pg_catalog.lower(v_email)
           and v_known.role_keys = (select pg_catalog.array_agg(
                                             k.key order by k.key collate pg_catalog."C")
                                      from pg_catalog.unnest(p_role_keys) as k(key))
           and v_known.party_id = p_party_id
           and v_known.accepted_at is null
           and v_known.revoked_at is null
           and v_known.expires_at > pg_catalog.now() then 'replayed'
      else 'conflict'
    end;
    return next;
    return;
  end if;

  if v_at.project_status <> 'active' then
    outcome := 'project_archived';
    return next;
    return;
  end if;
  if not v_at.has_definition then
    outcome := 'setup_pending';
    return next;
    return;
  end if;
  select * into v_check
    from public.app_role_check(p_project_id => p_project_id, p_role_keys => p_role_keys,
                               p_party_id => p_party_id, p_level => v_at.level,
                               p_party_required => true);
  if v_check.outcome <> 'ok' then
    outcome := v_check.outcome;
    return next;
    return;
  end if;

  -- app_member_touchable is asked only about somebody who has a row here (0014).
  select pm.* into v_member
    from public.app_user as u
    join public.project_member as pm on pm.user_id = u.id and pm.project_id = p_project_id
   where pg_catalog.lower(u.email) = pg_catalog.lower(v_email);
  if v_member.active then
    v_problem := 'already_member';
  elsif v_at.level <> 'owner' then
    if v_member.id is not null then
      v_problem := case
        when public.app_person_is_removed(p_user => v_member.user_id, p_account => v_at.account_id)
          then 'person_removed'
        else nullif(public.app_member_touchable(
                      p_actor => v_at.user_id, p_level => v_at.level,
                      p_project_id => p_project_id, p_user => v_member.user_id), 'ok')
      end;
    end if;
    if v_problem is null and public.app_restricted_invitation_waits(p_project_id, v_email) then
      v_problem := 'role_not_allowed';
    end if;
  end if;

  if v_problem is null
     and ((select pg_catalog.count(*) from public.invitation as i
            where i.project_id = p_project_id
              and i.created_at > pg_catalog.now() - '24 hours'::pg_catalog.interval) >= 100
          or (select pg_catalog.count(*) from public.project_member as pm
               where pm.project_id = p_project_id and pm.active)
             + (select pg_catalog.count(*) from public.invitation as i
                 where i.project_id = p_project_id
                   and i.accepted_at is null
                   and i.revoked_at is null
                   and i.expires_at > pg_catalog.now()
                   and pg_catalog.lower(i.email) <> pg_catalog.lower(v_email)) >= 500) then
    v_problem := 'limit_reached';
  end if;
  if v_problem is not null then
    outcome := v_problem;
    return next;
    return;
  end if;

  -- The old invitation goes first, expired or not: one unclosed invitation per address. The lifetime
  -- is in hours because the length of a "day" depends on the caller's time zone setting.
  begin
    replaced := public.app_invitations_withdraw(
      p_project_ids => array[p_project_id], p_email => v_email, p_sender => null,
      p_actor => v_at.user_id, p_event_id => null) > 0;
    insert into public.invitation (id, account_id, project_id, email, role_keys, party_id,
                                   token_hash, expires_at, created_by)
    values (p_invitation_id, v_at.account_id, p_project_id, v_email, v_check.role_keys, p_party_id,
            p_invite_token_hash, pg_catalog.now() + '168 hours'::pg_catalog.interval,
            v_at.user_id);
  exception when unique_violation then
    -- The same id in another project at the same moment (another lock), or a key that was used
    -- before; the withdrawal above is undone with it. Any other index would be a mistake here.
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint not in ('invitation_pkey', 'invitation_token_hash_key') then
      raise;
    end if;
    outcome := 'conflict';
    replaced := null;
    return next;
    return;
  end;
  perform public.app_people_log(
    p_project_id => p_project_id, p_actor => v_at.user_id,
    p_source_ref => 'invitation:' || p_invitation_id, p_action => 'invited', p_before => null,
    p_after => pg_catalog.jsonb_build_object('role_keys', v_check.role_keys,
                                             'party_id', p_party_id),
    p_event_id => null);

  outcome := 'created';
  return next;
end
$fn$;

revoke all on function app_invitation_create(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text[], pg_catalog.uuid, pg_catalog.bytea) from public;
grant execute on function app_invitation_create(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid, pg_catalog.text, pg_catalog.text[], pg_catalog.uuid, pg_catalog.bytea)
  to qualitek_app_access;

-- Withdraws an invitation of this project, expired ones and those of an archived project included:
-- 'revoked', also when it was withdrawn before (nothing is written then). 'closed' for an accepted
-- one, which is a membership by now, and for one whose address was hidden: that row is frozen. A
-- manager does not withdraw an invitation with a restricted role ('role_not_allowed').
create function app_invitation_revoke(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                      p_invitation_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_inv public.invitation%rowtype;
begin
  if p_invitation_id is null then
    raise exception 'app: invalid argument p_invitation_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;

  select * into v_inv from public.invitation as i
   where i.id = p_invitation_id and i.project_id = p_project_id
     for update;
  outcome := case
    when not found then 'not_found'
    when v_inv.revoked_at is not null then 'revoked'
    when v_inv.accepted_at is not null or v_inv.email_hidden_at is not null then 'closed'
    when v_at.level <> 'owner' and public.app_roles_restricted(p_project_id, v_inv.role_keys)
      then 'role_not_allowed'
  end;
  if outcome is null then
    update public.invitation as i
       set revoked_at = pg_catalog.now(), revoked_by = v_at.user_id
     where i.id = v_inv.id;
    perform public.app_people_log(
      p_project_id => p_project_id, p_actor => v_at.user_id,
      p_source_ref => 'invitation:' || v_inv.id, p_action => 'invitation_revoked',
      p_before => pg_catalog.jsonb_build_object('role_keys', v_inv.role_keys,
                                                'party_id', v_inv.party_id),
      p_after => null, p_event_id => null);
    outcome := 'revoked';
  end if;
  return next;
end
$fn$;

revoke all on function app_invitation_revoke(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;
grant execute on function app_invitation_revoke(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  to qualitek_app_access;

-- The project's invitations for somebody with a level, newest first; no row for anybody else. Those
-- that are neither accepted nor withdrawn, however old, and those closed in the last 30 days. email
-- is null once it was hidden. can_change: the caller may withdraw and renew it, the same answer
-- app_invitation_revoke gives (a test compares the two); the restricted roles are worked out once,
-- not per row. Never returns token_hash.
create function app_project_invitations(p_token_hash pg_catalog.bytea,
                                        p_project_id pg_catalog.uuid)
returns table (invitation_id pg_catalog.uuid, email pg_catalog.text,
               role_keys pg_catalog.text[], party_id pg_catalog.uuid, state pg_catalog.text,
               created_at pg_catalog.timestamptz, expires_at pg_catalog.timestamptz,
               can_change pg_catalog.bool)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_level pg_catalog.text;
  v_restricted pg_catalog.text[];
begin
  v_level := public.app_project_people_level(p_token_hash, p_project_id);
  if v_level is null then
    return;
  end if;
  select coalesce(pg_catalog.array_agg(r.key), '{}'::pg_catalog.text[]) into v_restricted
    from pg_catalog.jsonb_each(public.app_definition_roles(p_project_id)) as r(key, role)
   where public.app_role_is_restricted(r.role);

  return query
  select i.id, i.email, i.role_keys, i.party_id,
         case when i.accepted_at is not null then 'accepted'
              when i.revoked_at is not null then 'revoked'
              when i.expires_at <= pg_catalog.now() then 'expired'
              else 'open' end,
         i.created_at, i.expires_at,
         i.accepted_at is null and i.revoked_at is null and i.email_hidden_at is null
           and (v_level = 'owner' or not i.role_keys && v_restricted)
    from public.invitation as i
   where i.project_id = p_project_id
     and (coalesce(i.accepted_at, i.revoked_at) is null
          or coalesce(i.accepted_at, i.revoked_at)
             > pg_catalog.now() - '720 hours'::pg_catalog.interval)
   order by i.created_at desc, i.id;
end
$fn$;

revoke all on function app_project_invitations(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_project_invitations(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;

-- 3. For the person who holds the link.

-- What the page of the link shows, without a session: 'open' with the names, the labels of the
-- roles, the last day and the project's time zone; otherwise the state alone (app_invitation_state),
-- 'not_found', or 'throttled' with the seconds to wait (app_invitation_miss). The address is only
-- given masked, one character on each side of the @: whoever finds the link must not learn which
-- address to register. A role the definition no longer has is left out; accepting then answers
-- 'outdated'. Locks nothing.
create function app_invitation_preview(p_invite_key pg_catalog.bytea, p_ip_key pg_catalog.bytea)
returns table (outcome pg_catalog.text, account_name pg_catalog.text,
               project_name pg_catalog.text, role_labels pg_catalog.jsonb,
               party_name pg_catalog.text, masked_email pg_catalog.text,
               expires_at pg_catalog.timestamptz, timezone pg_catalog.text,
               retry_after_seconds pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_retry pg_catalog.int4;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: the invitation functions require the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_invite_key, 'p_invite_key');
  perform public.auth_require_32(p_ip_key, 'p_ip_key');

  return query
  select s.state, d.account_name, d.project_name, d.role_labels, d.party_name, d.masked_email,
         d.expires_at, d.timezone, null::pg_catalog.int4
    from public.invitation as i
   cross join lateral (select public.app_invitation_state(i.id) as state) as s
    left join lateral (
      select a.name as account_name, p.name as project_name, pt.name as party_name,
             (with r as materialized (select public.app_definition_roles(p.id) as roles)
              select coalesce(
                       pg_catalog.jsonb_agg(r.roles -> k.key -> 'label' order by k.place),
                       '[]'::pg_catalog.jsonb)
                from r
               cross join pg_catalog.unnest(i.role_keys) with ordinality as k(key, place)
               where pg_catalog.jsonb_typeof(r.roles -> k.key -> 'label') = 'object')
               as role_labels,
             pg_catalog.left(i.email, 1) || '•••@'
               || pg_catalog.left(pg_catalog.split_part(i.email, '@', 2), 1) || '•••'
               as masked_email,
             i.expires_at, p.timezone
        from public.project as p
        join public.account as a on a.id = p.account_id
        join public.party as pt on pt.id = i.party_id and pt.project_id = p.id
       where p.id = i.project_id) as d on s.state = 'open'
   where i.token_hash = pg_catalog.sha256(p_invite_key);
  if not found then
    v_retry := public.app_invitation_miss(p_ip_key);
    outcome := case when v_retry > 0 then 'throttled' else 'not_found' end;
    retry_after_seconds := nullif(v_retry, 0);
    return next;
  end if;
end
$fn$;

revoke all on function app_invitation_preview(pg_catalog.bytea, pg_catalog.bytea) from public;
grant execute on function app_invitation_preview(pg_catalog.bytea, pg_catalog.bytea)
  to qualitek_app_access;

-- Accepts an invitation as the session's user, once (decision 0013 §9, "app_invitation_accept
-- sırası"):
--   1. A key that opens nothing: 'not_found' or 'throttled' (app_invitation_miss).
--   2. 'used', 'revoked', 'expired'; the person who used it and still is an active member gets
--      'replayed'. Then the address, in any letters: 'email_mismatch'.
--      'unavailable' and 'project_archived'.
--   3. The locks, account FOR SHARE, project FOR NO KEY UPDATE, the invitation FOR UPDATE, and
--      step 2 again under them. Whoever step 2 refuses the first time locks nothing.
--   4. 'outdated' when the invitation could not be opened any more: whoever sent it has no level
--      now, may not give these roles for this party, may not touch the person's row in this
--      project, or is a manager and an owner took the person out of the company.
--   5. 'already_member' for an active member, whose roles stay. An inactive row takes the roles and
--      the party and becomes active; otherwise a row is added by the sender. An owner's invitation
--      takes a removed person back into the company: person_restored, by the owner who sent it.
--   6. The invitation is closed and the operation written, by the person accepting.
-- project_id is filled for 'accepted', 'replayed' and 'already_member' only; invitation_id for every
-- invitation that was found, for the server's log.
create function app_invitation_accept(p_token_hash pg_catalog.bytea,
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
      when v_state = 'used' and v_inv.accepted_by = v_user and v_member.active then 'replayed'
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

revoke all on function app_invitation_accept(pg_catalog.bytea, pg_catalog.bytea,
  pg_catalog.bytea) from public;
grant execute on function app_invitation_accept(pg_catalog.bytea, pg_catalog.bytea,
  pg_catalog.bytea) to qualitek_app_access;
