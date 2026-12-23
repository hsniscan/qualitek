-- The turn of a project (decision 0018, İş 4-4c): an advisory lock of the project, taken before
-- its row, that is handed out in the order it was asked for.
--
-- The row alone keeps a write and a change of the people, the roles or the packages apart, but it
-- has no queue: writers hold it FOR SHARE side by side, each new one walks past a change that waits
-- FOR NO KEY UPDATE, and with four people writing without a pause a removal never came to an end. A
-- write now takes the turn shared (runInProjectScope, db/src/project-turn.ts), a change takes it
-- alone, and nobody passes somebody who waits: a change waits only for the writes under way.
--
-- Order: the account row, the turn, the project row, and what is below it. Taken before the account
-- row, it would deadlock with taking a person out of the account, which knows its projects only
-- once the account is locked. The row locks stay, and what is right depends on them alone: a path
-- that forgets the turn opens no race, it only waits as before. Always the lock of the transaction
-- (_xact_): a session's lock would go back to the pool with its connection.
--
-- The four functions below lock for every path that changes a project (decision 0011 §4, the
-- table). Each is the last body it had, from the file named above it, with only the turn added;
-- what they answer and why is described there. "create or replace" keeps the owner and the
-- privileges.

-- The key of a project's turn. Two projects with the same key would wait for each other for
-- nothing, and that is all. The application may run it: the server takes the turn of a write, and
-- the key must not be worked out in two places. It reads no table and answers for any uuid.
create function app_project_lock_key(p_project_id pg_catalog.uuid)
returns pg_catalog.int8
language sql immutable strict parallel safe
set search_path = ''
as $fn$
  select pg_catalog.uuid_hash_extended(p_project_id, 18)
$fn$;

revoke all on function app_project_lock_key(pg_catalog.uuid) from public;
grant execute on function app_project_lock_key(pg_catalog.uuid) to qualitek_app_access;

-- 0014: parties, invitations and members of one project; roles too, through app_definition_lock.
create or replace function app_people_lock(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, user_id pg_catalog.uuid, account_id pg_catalog.uuid,
               level pg_catalog.text, project_status pg_catalog.text,
               has_definition pg_catalog.bool)
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
  v_account pg_catalog.uuid;
  v_level pg_catalog.text;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: the project people functions require the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return query select 'not_authenticated'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.uuid, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.bool;
    return;
  end if;
  select p.account_id into v_account from public.project as p where p.id = p_project_id;

  for v_pass in 1..2 loop
    if v_pass = 2 then
      perform 1 from public.account as a where a.id = v_account for share;
      perform pg_catalog.pg_advisory_xact_lock(public.app_project_lock_key(p_project_id));
      perform 1 from public.project as p where p.id = p_project_id for no key update;
    end if;
    v_level := public.app_people_level(v_user, p_project_id);
    if v_level is null then
      return query
      select case when public.app_can_see_project(v_user, p_project_id)
                  then 'forbidden' else 'not_found' end::pg_catalog.text,
             null::pg_catalog.uuid, null::pg_catalog.uuid, null::pg_catalog.text,
             null::pg_catalog.text, null::pg_catalog.bool;
      return;
    end if;
  end loop;

  return query
  select 'locked'::pg_catalog.text, v_user, v_account, v_level, p.status,
         p.current_definition_id is not null
    from public.project as p where p.id = p_project_id;
end
$fn$;

-- 0011: installing packages and undoing it.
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

-- 0016: accepting an invitation.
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

-- 0015: taking a person out of the company account. The turns of all its projects first, each key
-- once and in the order of the keys, then the rows, in the order of their ids.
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
