-- Changing the roles of a project (decision 0014 §12 to §14, İş 4-5b): who may, what a removal would
-- do, and the one function that puts the changed definition in force and cleans up after a role that
-- is gone. What the change is and what its rows say is the server's (İş 4-6); this file keeps only
-- what must hold even if the server is wrong:
--   - the current definition changes only by a patch of this transaction, on top of the one in force;
--   - a manager never touches a role with power over the project or a role of their own;
--   - an administrator role stays, and a member who has one if there was one;
--   - a role that is taken away is left with no member and in no unclosed invitation. Otherwise
--     taking the change back would hand it to them again.
--
-- The functions follow the rules at the top of 0008: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, invalid arguments raise QK010 naming the
-- argument, and the two that lock raise QK012 outside READ COMMITTED. They run as the owner, who
-- bypasses row level security, so every query names the project. No package and no role is named
-- here (rule 1). The rows of a role change need no new constraint: definition_version,
-- definition_patch and operation take them as they are (0002, 0003, 0009).

-- 1. Who may change roles. Closed to the application; none of these checks who is asking.

-- An administrator role: it edits the definition, manages users and sees every party, all in one
-- role. The criterion of app_project_install_roles (0011) and of adminRoleKeys in libs/definition;
-- db/tests/role-change-criteria.test.ts compares them. Never null.
create function app_role_is_admin(p_role pg_catalog.jsonb)
returns pg_catalog.bool
language sql immutable
set search_path = ''
as $fn$
  select coalesce(p_role -> 'definition' = '"edit"'::pg_catalog.jsonb
                    and p_role -> 'manage_users' = 'true'::pg_catalog.jsonb
                    and p_role -> 'party_scope' = '"all"'::pg_catalog.jsonb,
                  false)
$fn$;

revoke all on function app_role_is_admin(pg_catalog.jsonb) from public;

-- Whether the person may change the roles of the project: an active owner of its active account, or
-- an active member with an administrator role that works for them (app_role_needs_party). Not the
-- same as app_people_level: 'manager' there does not look at the definition right. Whoever has an
-- administrator role is a manager there too.
create function app_definition_editor(p_user pg_catalog.uuid, p_project_id pg_catalog.uuid)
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

revoke all on function app_definition_editor(pg_catalog.uuid, pg_catalog.uuid) from public;

-- What these roles of a member become when p_from_role is replaced by p_move_to_role: the rest stays,
-- the new one is there once, in byte order, the form that is stored. Without a role to move to the
-- old one only goes.
create function app_role_keys_moved(p_role_keys pg_catalog.text[], p_from_role pg_catalog.text,
                                    p_move_to_role pg_catalog.text)
returns pg_catalog.text[]
language sql immutable
set search_path = ''
as $fn$
  select coalesce(pg_catalog.array_agg(k.key order by k.key collate pg_catalog."C"),
                  '{}'::pg_catalog.text[])
    from (select u.key from pg_catalog.unnest(p_role_keys) as u(key) where u.key <> p_from_role
          union
          select p_move_to_role
           where p_move_to_role is not null and p_from_role = any (p_role_keys)) as k(key)
$fn$;

revoke all on function app_role_keys_moved(pg_catalog.text[], pg_catalog.text, pg_catalog.text)
  from public;

-- Whether an active member of the project has an administrator role that works for them, by the
-- current definition. With p_from_role: whether one still would after that role was replaced by
-- p_move_to_role (app_role_keys_moved). An owner of the account counts only as such a member.
create function app_project_has_admin_member(p_project_id pg_catalog.uuid,
                                             p_from_role pg_catalog.text,
                                             p_move_to_role pg_catalog.text)
returns pg_catalog.bool
language sql stable
set search_path = ''
as $fn$
  select exists (
    select 1
      from pg_catalog.jsonb_each(public.app_definition_roles(p_project_id)) as r(key, role)
      join public.project_member as pm
        on r.key = any (case when p_from_role is null then pm.role_keys
                             else public.app_role_keys_moved(pm.role_keys, p_from_role,
                                                             p_move_to_role) end)
     where pm.project_id = p_project_id
       and pm.active
       and public.app_role_is_admin(r.role)
       and (pm.party_id is not null or not public.app_role_needs_party(r.role)))
$fn$;

revoke all on function app_project_has_admin_member(pg_catalog.uuid, pg_catalog.text,
  pg_catalog.text) from public;

-- The check and the locks the two functions that change roles share. outcome is 'locked' with what
-- is true under the locks; otherwise the answer to give, alone: 'not_authenticated'; 'not_found' for
-- a project the person does not see; 'forbidden' for somebody who may not change roles, although they
-- may manage people. First without a lock, so whoever is refused there locks nothing and waits for
-- nothing; then app_people_lock takes the two locks (account FOR SHARE, project FOR NO KEY UPDATE)
-- and the question is asked again. Asked a second time in one transaction it waits for nothing.
create function app_definition_editor_lock(p_token_hash pg_catalog.bytea,
                                           p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, user_id pg_catalog.uuid, level pg_catalog.text,
               project_status pg_catalog.text, current_definition_id pg_catalog.uuid)
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
  v_at pg_catalog.record;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: the role change functions require the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  outcome := case
    when v_user is null then 'not_authenticated'
    when public.app_definition_editor(p_user => v_user, p_project_id => p_project_id) then null
    when public.app_can_see_project(v_user, p_project_id) then 'forbidden'
    else 'not_found'
  end;
  if outcome is null then
    select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
    if v_at.outcome <> 'locked' then
      outcome := v_at.outcome;
    elsif not public.app_definition_editor(p_user => v_user, p_project_id => p_project_id) then
      outcome := 'forbidden';
    end if;
  end if;
  if outcome is not null then
    return next;
    return;
  end if;

  return query
  select 'locked'::pg_catalog.text, v_user, v_at.level, p.status, p.current_definition_id
    from public.project as p where p.id = p_project_id;
end
$fn$;

revoke all on function app_definition_editor_lock(pg_catalog.bytea, pg_catalog.uuid) from public;

-- 2. A role that goes away. Closed to the application.

-- What happens to those who have the role when it is taken away and its active members move to
-- p_move_to_role, by the current definition, for a caller of this level (decision 0014 §13). Asked
-- before the change (app_role_removal) and after it (app_definition_activate), where the role is no
-- longer in the definition. Writes nothing.
--   members          [{ id, active }]: every membership with the role, by id
--   moved, cleared   how many of them are active and change, or inactive and only lose the role
--   invitations      what is withdrawn: every unclosed invitation with the role and every one to the
--                    address of a member who moves (app_member_activate), one that is both once.
--                    Not one whose address is hidden: the row is frozen
--   problem          the first thing in the way, or null; blocked_members are those it is about, all
--                    for this one reason. Somebody in the way for another reason is not named: the
--                    next answer says so, once this one is out of the way
-- In this order:
--   role_in_use      somebody active has it and no role to move to was given
--   person_removed   a manager: an owner took the person out of the company
--   forbidden, role_not_allowed
--                    a manager: what app_member_touchable says about the person
--   the answers of app_role_check for the roles they would have. Keys the definition does not know
--                    are left out of the question: an old one must not keep every role in place
--   role_not_allowed a manager: a usable invitation with this role also gives a restricted one, so
--                    it was an owner's. Expired, it protects nothing (decision 0013 §2)
-- Before all of them 'not_authenticated', when the session is not that of somebody of this level any
-- more. The two lists below are asked with the session, and it can end while the caller waits for a
-- lock: they are empty then, and an empty list has nothing in the way. This function is stable, so
-- the question reads the same moment as the lists.
--
-- With 500 members no rule is asked per member: can_change of app_project_members is the answer of
-- app_member_touchable worked out once, and app_role_check is asked once for each different set of
-- roles, party and "owns the account".
create function app_role_removal_plan(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                      p_actor pg_catalog.uuid, p_level pg_catalog.text,
                                      p_role_key pg_catalog.text, p_move_to_role pg_catalog.text)
returns table (problem pg_catalog.text, blocked_members pg_catalog.uuid[],
               members pg_catalog.jsonb, invitations pg_catalog.uuid[],
               moved pg_catalog.int4, cleared pg_catalog.int4)
language plpgsql stable
set search_path = ''
as $fn$
declare
  -- Stands for what app_member_touchable will say; no outcome has this name.
  c_untouchable constant pg_catalog.text := 'untouchable';
  v_roles pg_catalog.jsonb := public.app_definition_roles(p_project_id);
  v_addresses pg_catalog.text[];
  v_offered pg_catalog.text[];
  v_guarded pg_catalog.bool;
begin
  with holders as materialized (
    select m.member_id, m.active, pg_catalog.lower(m.email) as email, m.party_id,
           m.is_account_owner, m.person_removed, m.can_change,
           array(select k.key
                   from pg_catalog.unnest(public.app_role_keys_moved(m.role_keys, p_role_key,
                                                                     p_move_to_role)) as k(key)
                  where v_roles ? k.key or k.key = p_move_to_role) as known
      from public.app_project_members(p_token_hash, p_project_id) as m
     where p_role_key = any (m.role_keys)
  ), checks as materialized (
    select d.known, d.party_id, d.is_account_owner, c.outcome
      from (select distinct h.known, h.party_id, h.is_account_owner
              from holders as h
             where h.active and p_move_to_role <> p_role_key) as d
     cross join lateral public.app_role_check(
       p_project_id => p_project_id, p_role_keys => d.known, p_party_id => d.party_id,
       p_level => p_level, p_party_required => not d.is_account_owner) as c
  ), judged as materialized (
    select h.member_id, h.active, h.email,
           case when not h.active then null
                when p_move_to_role is null then 'role_in_use'
                when p_level <> 'owner' and h.person_removed then 'person_removed'
                when not h.can_change then c_untouchable
                -- The role that goes is still in the definition when this is asked beforehand.
                when c.outcome is null then 'role_unknown'
                else nullif(c.outcome, 'ok') end as problem
      from holders as h
      left join checks as c on h.active
                           and c.known = h.known
                           and c.party_id is not distinct from h.party_id
                           and c.is_account_owner = h.is_account_owner
  ), first as (
    select j.problem
      from judged as j
     where j.problem is not null
     order by pg_catalog.array_position(array['role_in_use', 'person_removed', c_untouchable],
                                        j.problem) nulls last,
              j.member_id
     limit 1
  )
  select (select f.problem from first as f),
         coalesce(pg_catalog.array_agg(j.member_id order by j.member_id)
                    filter (where j.problem = (select f.problem from first as f)), '{}'),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'id', j.member_id, 'active', j.active) order by j.member_id), '[]'),
         pg_catalog.count(*) filter (where j.active),
         pg_catalog.count(*) filter (where not j.active),
         coalesce(pg_catalog.array_agg(j.email) filter (where j.active), '{}')
    into problem, blocked_members, members, moved, cleared, v_addresses
    from judged as j;

  -- v_offered: the addresses for which an owner's offer waits that the caller may not withdraw.
  select coalesce(pg_catalog.array_agg(i.invitation_id order by i.invitation_id)
                    filter (where p_role_key = any (i.role_keys)
                               or pg_catalog.lower(i.email) = any (v_addresses)), '{}'),
         coalesce(pg_catalog.array_agg(pg_catalog.lower(i.email))
                    filter (where i.state = 'open' and not i.can_change), '{}'),
         coalesce(pg_catalog.bool_or(p_role_key = any (i.role_keys)
                                     and i.state = 'open' and not i.can_change), false)
    into invitations, v_offered, v_guarded
    from public.app_project_invitations(p_token_hash, p_project_id) as i
   where i.state in ('open', 'expired')
     and i.email is not null;

  if problem = c_untouchable then
    problem := public.app_member_touchable(
      p_actor => p_actor, p_level => p_level, p_project_id => p_project_id,
      p_user => (select pm.user_id from public.project_member as pm
                  where pm.id = blocked_members[1]));
    -- Only for a member with such an offer the answer can be another one than 'forbidden'; so the
    -- rule is asked about them and not about everybody.
    blocked_members := array(
      select pm.id
        from public.project_member as pm
        join public.app_user as u on u.id = pm.user_id
       where pm.id = any (blocked_members)
         and problem = case when pg_catalog.lower(u.email) = any (v_offered)
                            then public.app_member_touchable(
                              p_actor => p_actor, p_level => p_level,
                              p_project_id => p_project_id, p_user => pm.user_id)
                            else 'forbidden' end
       order by pm.id);
  end if;
  if problem is null and v_guarded then
    problem := 'role_not_allowed';
  end if;
  if public.app_project_people_level(p_token_hash, p_project_id) is distinct from p_level then
    problem := 'not_authenticated';
    blocked_members := '{}';
  end if;
  return next;
end
$fn$;

revoke all on function app_role_removal_plan(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text, pg_catalog.text) from public;

-- Withdraws the invitations of the project that name this role: app_invitations_withdraw looks for
-- an address or a sender and not for a role. The same rows otherwise: neither accepted nor withdrawn,
-- expired ones included, the address not hidden. Each leaves its operation. The caller holds the
-- locks and has asked app_role_removal_plan.
create function app_role_invitations_withdraw(p_project_id pg_catalog.uuid,
                                              p_role_key pg_catalog.text,
                                              p_actor pg_catalog.uuid)
returns void
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_row pg_catalog.record;
begin
  for v_row in
    update public.invitation as i
       set revoked_at = pg_catalog.now(), revoked_by = p_actor
     where i.project_id = p_project_id
       and i.accepted_at is null
       and i.revoked_at is null
       and i.email_hidden_at is null
       and p_role_key = any (i.role_keys)
    returning i.id, i.role_keys, i.party_id
  loop
    perform public.app_people_log(
      p_project_id => p_project_id, p_actor => p_actor,
      p_source_ref => 'invitation:' || v_row.id, p_action => 'invitation_revoked',
      p_before => pg_catalog.jsonb_build_object('role_keys', v_row.role_keys,
                                                'party_id', v_row.party_id),
      p_after => null, p_event_id => null);
  end loop;
end
$fn$;

revoke all on function app_role_invitations_withdraw(pg_catalog.uuid, pg_catalog.text,
  pg_catalog.uuid) from public;

-- 3. The functions of the application.

-- The first call of a role change inside the project scope: takes the two locks (held until the
-- transaction ends) and says as whom the person changes roles ('owner' or 'manager') and what the
-- project's status and current definition are under them. Writes nothing. An archived project and one
-- without a definition are locked and reported as such; the caller refuses them.
create function app_definition_lock(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, level pg_catalog.text, status pg_catalog.text,
               current_definition_id pg_catalog.uuid)
language sql volatile security definer
set search_path = ''
as $fn$
  select l.outcome, l.level, l.project_status, l.current_definition_id
    from public.app_definition_editor_lock(p_token_hash, p_project_id) as l
$fn$;

revoke all on function app_definition_lock(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_definition_lock(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;

-- What taking this role away would do, for somebody who may change roles: 'ok' with the plan of
-- app_role_removal_plan and the number of invitations that would be withdrawn. problem is null, or
-- what app_definition_activate would answer for a change that takes only this role away from an
-- active project. The project's status is not looked at: the caller knows it from
-- app_definition_lock, and in an archived one the activation is 'invalid_patch' whatever this says.
-- Besides those of the plan:
--   forbidden             a manager: the role has power over the project or is their own
--   no_admin_role         no administrator role would be left
--   no_definition_editor  a member has an administrator role now and none would
-- Otherwise 'not_authenticated', 'not_found', 'forbidden' (may not change roles) or 'role_unknown'
-- (not in the current definition), alone. Ids only: no name and no address. Writes nothing, locks
-- nothing; asked again under app_definition_lock the answer holds until the transaction ends.
create function app_role_removal(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                 p_role_key pg_catalog.text, p_move_to_role pg_catalog.text)
returns table (outcome pg_catalog.text, problem pg_catalog.text, blocked_members pg_catalog.uuid[],
               moved pg_catalog.int4, cleared pg_catalog.int4, revoked pg_catalog.int4,
               members pg_catalog.jsonb, invitations pg_catalog.uuid[])
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
  v_level pg_catalog.text;
  v_roles pg_catalog.jsonb;
  v_plan pg_catalog.record;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_role_key is null then
    raise exception 'app: invalid argument p_role_key' using errcode = 'QK010';
  end if;
  v_user := public.app_session_user_id(p_token_hash);
  v_roles := public.app_definition_roles(p_project_id);
  outcome := case
    when v_user is null then 'not_authenticated'
    when not public.app_definition_editor(p_user => v_user, p_project_id => p_project_id) then
      case when public.app_can_see_project(v_user, p_project_id) then 'forbidden'
           else 'not_found' end
    when not v_roles ? p_role_key then 'role_unknown'
    else 'ok'
  end;
  if outcome <> 'ok' then
    return next;
    return;
  end if;

  v_level := public.app_people_level(p_user => v_user, p_project_id => p_project_id);
  select * into v_plan
    from public.app_role_removal_plan(
      p_token_hash => p_token_hash, p_project_id => p_project_id, p_actor => v_user,
      p_level => v_level, p_role_key => p_role_key, p_move_to_role => p_move_to_role);
  problem := case
    when v_level <> 'owner'
         and (public.app_role_is_restricted(v_roles -> p_role_key)
              or exists (select 1 from public.project_member as pm
                          where pm.project_id = p_project_id
                            and pm.user_id = v_user
                            and p_role_key = any (pm.role_keys))) then 'forbidden'
    when not exists (select 1 from pg_catalog.jsonb_each(v_roles) as r(key, role)
                      where r.key <> p_role_key and public.app_role_is_admin(r.role))
      then 'no_admin_role'
  end;
  -- What is about the role itself is about none of its members.
  blocked_members := case when problem is null then v_plan.blocked_members else '{}' end;
  problem := coalesce(problem, v_plan.problem);
  if problem is null
     and public.app_project_has_admin_member(p_project_id, null, null)
     and not public.app_project_has_admin_member(p_project_id, p_role_key, p_move_to_role) then
    problem := 'no_definition_editor';
  end if;
  moved := v_plan.moved;
  cleared := v_plan.cleared;
  revoked := pg_catalog.cardinality(v_plan.invitations);
  members := v_plan.members;
  invitations := v_plan.invitations;
  return next;
end
$fn$;

revoke all on function app_role_removal(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text,
  pg_catalog.text) from public;
grant execute on function app_role_removal(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text,
  pg_catalog.text) to qualitek_app_access;

-- Puts a change of roles, or the taking back of the last one, in force and cleans up after the role
-- it took away. 'activated' with how many active members moved, inactive ones were cleared and
-- invitations withdrawn; any other answer comes alone and nothing is changed: the work is done in a
-- block that is undone as a whole. The caller compares the numbers with what the person agreed to.
--
-- After the check of the person (app_definition_editor_lock), in this order:
--   invalid_patch     anything of this is not so: the project is active; the patch is of this project,
--                     decided by the caller in this transaction (decided_at = now()), and starts from
--                     the current definition; its result is a version of this project on top of that
--                     one; it is 'applied' and the version a 'screen' one, or 'reverted', the version
--                     a 'revert' one and what it undoes is the applied change that wrote the current
--                     definition. An installation and its undoing are not (app_install_set_definition).
--                     Also: more than one role is gone; or a role to move to is given although none
--                     is gone or the change is an undo, whose members are moved beforehand
--   forbidden         a manager, and a role with power over the project in either version
--                     (app_role_is_restricted), or one of the caller's own, is not the same in both
--   no_admin_role     the new version has no administrator role
--   the problems of app_role_removal_plan for the role that is gone, by the new version
--   no_definition_editor  a member had an administrator role that works, and none has now
--   plan_mismatch     the members who have the role, or the invitations that were withdrawn, are not
--                     exactly those the plan has checked: a fault of the database. The plan reads
--                     lists meant for the screen and the work reads the tables; what was not checked
--                     is never written
--   roles_orphaned    the role is left with a member or in an unclosed invitation all the same: a
--                     fault of the database, never of the caller. Only the role of this change is
--                     looked for: an old key somewhere else must not stop every change
--
-- Which role is gone is read from the two versions, never from an argument. Every membership and
-- invitation it changes leaves its own operation: member_role_moved, member_role_cleared,
-- invitation_revoked. An inactive member loses the role without a question: becoming active again
-- needs new roles anyway (decision 0013 §7).
create function app_definition_activate(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                        p_patch_id pg_catalog.uuid, p_move_to_role pg_catalog.text)
returns table (outcome pg_catalog.text, moved pg_catalog.int4, cleared pg_catalog.int4,
               revoked pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_patch pg_catalog.record;
  v_before pg_catalog.jsonb;
  v_after pg_catalog.jsonb;
  v_own pg_catalog.text[];
  v_gone pg_catalog.text[];
  v_role pg_catalog.text;
  v_had_admin pg_catalog.bool;
  v_unclosed pg_catalog.uuid[];
  v_withdrawn pg_catalog.uuid[];
  v_plan pg_catalog.record;
  v_problem pg_catalog.text;
  v_member pg_catalog.record;
begin
  if p_patch_id is null then
    raise exception 'app: invalid argument p_patch_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_definition_editor_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    outcome := v_at.outcome;
    return next;
    return;
  end if;

  select dp.result_version_id, dp.status into v_patch
    from public.definition_patch as dp
    join public.definition_version as v on v.id = dp.result_version_id
                                       and v.project_id = dp.project_id
                                       and v.parent_id = dp.base_version_id
   where dp.id = p_patch_id
     and dp.project_id = p_project_id
     and dp.decided_by = v_at.user_id
     and dp.decided_at = pg_catalog.now()
     and dp.base_version_id = v_at.current_definition_id
     and (dp.status = 'applied' and v.source = 'screen'
          or dp.status = 'reverted' and v.source = 'revert'
             and exists (select 1 from public.definition_patch as undone
                          where undone.id = dp.reverts_patch_id
                            and undone.project_id = dp.project_id
                            and undone.status = 'applied'
                            and undone.base_version_id is not null
                            and undone.result_version_id = dp.base_version_id));
  if not found or v_at.project_status <> 'active' then
    outcome := 'invalid_patch';
    return next;
    return;
  end if;

  begin
    v_before := public.app_definition_roles(p_project_id);
    v_had_admin := public.app_project_has_admin_member(p_project_id, null, null);
    v_unclosed := array(select i.id from public.invitation as i
                         where i.project_id = p_project_id
                           and i.accepted_at is null and i.revoked_at is null);
    select pm.role_keys into v_own from public.project_member as pm
     where pm.project_id = p_project_id and pm.user_id = v_at.user_id;

    update public.project as p set current_definition_id = v_patch.result_version_id
     where p.id = p_project_id;
    v_after := public.app_definition_roles(p_project_id);
    v_gone := array(select b.key from pg_catalog.jsonb_object_keys(v_before) as b(key)
                     where not v_after ? b.key);
    v_role := v_gone[1];

    v_problem := case
      when pg_catalog.cardinality(v_gone) > 1 then 'invalid_patch'
      when p_move_to_role is not null and (v_role is null or v_patch.status = 'reverted')
        then 'invalid_patch'
      -- A role that is only in one version is compared with nothing, and nothing has no power:
      -- app_role_is_restricted is asked only about a role that is there.
      when v_at.level <> 'owner'
           and exists (select 1
                         from pg_catalog.jsonb_each(v_before) as b(key, role)
                         full join pg_catalog.jsonb_each(v_after) as n(key, role) on n.key = b.key
                        where b.role is distinct from n.role
                          and (b.key is not null and public.app_role_is_restricted(b.role)
                               or n.key is not null and public.app_role_is_restricted(n.role)
                               or coalesce(b.key, n.key) = any (v_own))) then 'forbidden'
      when not exists (select 1 from pg_catalog.jsonb_each(v_after) as n(key, role)
                        where public.app_role_is_admin(n.role)) then 'no_admin_role'
    end;
    if v_problem is null and v_role is not null then
      select * into v_plan
        from public.app_role_removal_plan(
          p_token_hash => p_token_hash, p_project_id => p_project_id, p_actor => v_at.user_id,
          p_level => v_at.level, p_role_key => v_role, p_move_to_role => p_move_to_role);
      v_problem := v_plan.problem;
      if v_problem is null
         and v_plan.members is distinct from (
           select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                             'id', pm.id, 'active', pm.active) order by pm.id), '[]')
             from public.project_member as pm
            where pm.project_id = p_project_id and v_role = any (pm.role_keys)) then
        v_problem := 'plan_mismatch';
      end if;
    end if;
    if v_problem is not null then
      raise exception '%', v_problem using errcode = 'QK017';
    end if;

    moved := 0;
    cleared := 0;
    if v_role is not null then
      for v_member in
        select pm.id, pm.user_id, pm.active, pm.role_keys, pm.party_id
          from public.project_member as pm
         where pm.project_id = p_project_id and v_role = any (pm.role_keys)
         order by pm.id
      loop
        if v_member.active then
          perform public.app_member_activate(
            p_project_id => p_project_id, p_user => v_member.user_id,
            p_role_keys => public.app_role_keys_moved(v_member.role_keys, v_role, p_move_to_role),
            p_party_id => v_member.party_id, p_actor => v_at.user_id,
            p_action => 'member_role_moved');
          moved := moved + 1;
        else
          -- Not app_member_activate: it would make the member active.
          update public.project_member as pm
             set role_keys = pg_catalog.array_remove(pm.role_keys, v_role)
           where pm.id = v_member.id;
          perform public.app_people_log(
            p_project_id => p_project_id, p_actor => v_at.user_id,
            p_source_ref => 'project_member:' || v_member.id, p_action => 'member_role_cleared',
            p_before => public.app_member_detail(v_member.role_keys, v_member.party_id, false),
            p_after => public.app_member_detail(
              pg_catalog.array_remove(v_member.role_keys, v_role), v_member.party_id, false),
            p_event_id => null);
          cleared := cleared + 1;
        end if;
      end loop;
      perform public.app_role_invitations_withdraw(
        p_project_id => p_project_id, p_role_key => v_role, p_actor => v_at.user_id);
    end if;
    -- Read back and not added up: app_member_activate withdraws invitations as well.
    v_withdrawn := array(select i.id from public.invitation as i
                          where i.id = any (v_unclosed) and i.revoked_at is not null
                          order by i.id);
    revoked := pg_catalog.cardinality(v_withdrawn);

    if v_had_admin and not public.app_project_has_admin_member(p_project_id, null, null) then
      raise exception 'no_definition_editor' using errcode = 'QK017';
    end if;
    if exists (select 1 from public.project_member as pm
                where pm.project_id = p_project_id and v_role = any (pm.role_keys))
       or exists (select 1 from public.invitation as i
                   where i.project_id = p_project_id
                     and i.accepted_at is null
                     and i.revoked_at is null
                     and i.email_hidden_at is null
                     and v_role = any (i.role_keys)) then
      raise exception 'roles_orphaned' using errcode = 'QK017';
    end if;
    if v_role is not null then
      if v_withdrawn is distinct from v_plan.invitations then
        raise exception 'plan_mismatch' using errcode = 'QK017';
      end if;
    end if;
  exception when sqlstate 'QK017' then
    -- Only the lines above raise it; it never leaves this function.
    get stacked diagnostics outcome = message_text;
    moved := null;
    cleared := null;
    revoked := null;
    return next;
    return;
  end;

  outcome := 'activated';
  return next;
end
$fn$;

revoke all on function app_definition_activate(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text) from public;
grant execute on function app_definition_activate(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid, pg_catalog.text) to qualitek_app_access;

-- 4. What the screens are told: which roles are administrator roles, and who would leave none.

-- As in 0017, with one more column. A column cannot be added with "create or replace": the function
-- is dropped and made again with the same privileges. admin: the role is an administrator's
-- (app_role_is_admin); restricted is wider, any single power over the project makes a role that.
drop function app_project_roles(pg_catalog.bytea, pg_catalog.uuid);

create function app_project_roles(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (role_key pg_catalog.text, label pg_catalog.jsonb, party_kind pg_catalog.text,
               needs_party pg_catalog.bool, sees_all pg_catalog.bool, restricted pg_catalog.bool,
               assignable pg_catalog.bool, admin pg_catalog.bool)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_level pg_catalog.text;
begin
  v_level := public.app_project_people_level(p_token_hash, p_project_id);
  if v_level is null then
    return;
  end if;
  return query
  select r.key, r.role -> 'label', coalesce(r.role ->> 'party_kind', 'any'),
         public.app_role_needs_party(r.role), s.sees_all, s.restricted,
         v_level = 'owner' or not s.restricted, public.app_role_is_admin(r.role)
    from pg_catalog.jsonb_each(public.app_definition_roles(p_project_id)) as r(key, role)
   cross join lateral (
     select r.role -> 'party_scope' is not distinct from '"all"'::pg_catalog.jsonb as sees_all,
            public.app_role_is_restricted(r.role) as restricted) as s
   order by r.key collate pg_catalog."C";
end
$fn$;

revoke all on function app_project_roles(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_project_roles(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;

-- As in 0015 but for sole_manager: nobody else in the project is an active member with an
-- administrator role that works for them. Until now any restricted role counted, so the warning did
-- not come when all who stayed could only spend, and nobody could change the roles any more.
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
    select p.id, p.name, d.labels, d.admin, d.admin_alone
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
           pm.active
             and coalesce(pm.role_keys && case when pm.party_id is null then pl.admin_alone
                                               else pl.admin end, false) as manages
      from places as pl
      join public.project_member as pm on pm.project_id = pl.id
  ), managers as (
    select m.project_id, pg_catalog.count(*) as total from members as m
     where m.manages group by m.project_id
  ), memberships as (
    select m.user_id, pg_catalog.bool_or(m.active) as active,
           pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', m.project_id,
             'name', m.name,
             'active', m.active,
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
