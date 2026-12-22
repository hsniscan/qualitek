-- The members of a project and the people of a company account (decision 0013 §1, §3, §7 to §11;
-- İş 3d-2b): who is in, roles and party, taking somebody out of a project, an owner's own role, and
-- taking somebody out of the company account. The tables are in 0013, the helpers in 0012 and 0014.
--
-- The functions follow the rules at the top of 0008: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, invalid arguments raise QK010 naming the
-- argument, writers raise QK012 outside READ COMMITTED. They run as the owner, who bypasses row
-- level security, so every query filters by the project or the account and by the user found from
-- the session token hash. p_member_id and p_user_id are the person acted on, never the person
-- acting. Helpers that take several ids of one type are called with named arguments.
--
-- Nothing here deletes a row, closes a user or ends a session: access is asked of the database with
-- every request, so the next one of a person taken out finds nothing.

-- 1. Helpers; none can be run by the application and none checks who is asking.

-- A membership as the operations keep it (decision 0013 §11).
create function app_member_detail(p_role_keys pg_catalog.text[], p_party_id pg_catalog.uuid,
                                  p_active pg_catalog.bool)
returns pg_catalog.jsonb
language sql immutable
set search_path = ''
as $fn$
  select pg_catalog.jsonb_build_object('role_keys', p_role_keys, 'party_id', p_party_id,
                                       'active', p_active)
$fn$;

revoke all on function app_member_detail(pg_catalog.text[], pg_catalog.uuid, pg_catalog.bool)
  from public;

-- The invitations of the account's projects that app_invitations_withdraw would touch, had it been
-- given all of them: neither accepted nor withdrawn, expired ones included, the address not hidden.
-- The address comes in small letters. Used to find the projects a removal has to lock and to say
-- beforehand how many invitations it will withdraw; a test compares both with what is withdrawn.
create function app_account_open_invitations(p_account pg_catalog.uuid)
returns table (invitation_id pg_catalog.uuid, project_id pg_catalog.uuid, email pg_catalog.text,
               sender_id pg_catalog.uuid)
language sql stable
set search_path = ''
as $fn$
  select i.id, i.project_id, pg_catalog.lower(i.email), i.created_by
    from public.project as p
    join public.invitation as i on i.project_id = p.id
   where p.account_id = p_account
     and i.accepted_at is null
     and i.revoked_at is null
     and i.email_hidden_at is null
$fn$;

revoke all on function app_account_open_invitations(pg_catalog.uuid) from public;

-- Gives p_user an active membership of the project with these roles and this party: a new row, the
-- inactive one again (activated_at starts anew) or a change of the active one. The caller holds the
-- locks of app_people_lock, has asked app_role_check (p_role_keys is its sorted answer) and, for a
-- manager, app_person_is_removed and app_member_touchable.
--
-- Also in the same transaction: the unclosed invitation to the person's address in this project is
-- withdrawn, or they would be a member and hold a usable invitation; and somebody who had been
-- taken out of the company account is taken back ('person_restored'), which only an owner gets as
-- far as. A membership that is like this already is not written and leaves no operation.
--
-- Not for accepting an invitation (0016): there the person who acts and the one who decided are two
-- people, and the invitation withdrawn here would be the one being accepted.
create function app_member_activate(p_project_id pg_catalog.uuid, p_user pg_catalog.uuid,
                                    p_role_keys pg_catalog.text[], p_party_id pg_catalog.uuid,
                                    p_actor pg_catalog.uuid, p_action pg_catalog.text)
returns void
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_account pg_catalog.uuid;
  v_old public.project_member%rowtype;
  v_member pg_catalog.uuid;
  v_before pg_catalog.jsonb;
begin
  select p.account_id into v_account from public.project as p where p.id = p_project_id;
  select * into v_old from public.project_member as pm
   where pm.project_id = p_project_id and pm.user_id = p_user;
  if not found then
    insert into public.project_member as pm (account_id, project_id, user_id, role_keys, party_id,
                                             active, created_by)
    values (v_account, p_project_id, p_user, p_role_keys, p_party_id, true, p_actor)
    returning pm.id into v_member;
  elsif not v_old.active
        or v_old.role_keys is distinct from p_role_keys
        or v_old.party_id is distinct from p_party_id then
    update public.project_member as pm
       set role_keys = p_role_keys, party_id = p_party_id, active = true,
           activated_at = case when pm.active then pm.activated_at else pg_catalog.now() end
     where pm.id = v_old.id
    returning pm.id into v_member;
    v_before := public.app_member_detail(v_old.role_keys, v_old.party_id, v_old.active);
  end if;
  if v_member is not null then
    perform public.app_people_log(p_project_id, p_actor, 'project_member:' || v_member, p_action,
      v_before, public.app_member_detail(p_role_keys, p_party_id, true), null);
  end if;

  perform public.app_invitations_withdraw(
    p_project_ids => array[p_project_id],
    p_email => (select u.email from public.app_user as u where u.id = p_user),
    p_sender => null, p_actor => p_actor, p_event_id => null);

  if public.app_person_is_removed(p_user => p_user, p_account => v_account) then
    insert into public.account_member_event (account_id, user_id, action, created_by)
    values (v_account, p_user, 'person_restored', p_actor);
  end if;
end
$fn$;

revoke all on function app_member_activate(pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text[],
  pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text) from public;

-- 2. The members of one project.

-- Every member of the project, inactive ones included, for somebody with a level (decision 0013 §3);
-- no row for anybody else. can_change: the caller may touch this membership, the same answer as
-- app_member_touchable for each row, which would read the definition once per member (about half a
-- second for 500): the restricted roles and the addresses they are offered to are worked out once.
-- A test compares the two. It says nothing about person_removed: a manager who may touch somebody
-- taken out of the company account still cannot take them back. Writes nothing, locks nothing.
create function app_project_members(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (member_id pg_catalog.uuid, user_id pg_catalog.uuid, display_name pg_catalog.text,
               email pg_catalog.text, role_keys pg_catalog.text[], party_id pg_catalog.uuid,
               active pg_catalog.bool, is_account_owner pg_catalog.bool,
               person_removed pg_catalog.bool, activated_at pg_catalog.timestamptz,
               can_change pg_catalog.bool)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_level pg_catalog.text;
  v_user pg_catalog.uuid;
  v_restricted pg_catalog.text[];
  v_offered pg_catalog.text[];
begin
  v_level := public.app_project_people_level(p_token_hash, p_project_id);
  if v_level is null then
    return;
  end if;
  v_user := public.app_session_user_id(p_token_hash);
  select coalesce(pg_catalog.array_agg(r.key), '{}') into v_restricted
    from pg_catalog.jsonb_each(public.app_definition_roles(p_project_id)) as r(key, role)
   where public.app_role_is_restricted(r.role);
  select coalesce(pg_catalog.array_agg(pg_catalog.lower(i.email)), '{}') into v_offered
    from public.invitation as i
   where i.project_id = p_project_id
     and i.email is not null
     and i.accepted_at is null
     and i.revoked_at is null
     and i.expires_at > pg_catalog.now()
     and i.role_keys && v_restricted;

  return query
  select pm.id, pm.user_id, u.display_name, u.email, pm.role_keys, pm.party_id, pm.active,
         o.is_owner, public.app_person_is_removed(p_user => pm.user_id, p_account => pm.account_id),
         pm.activated_at,
         v_level = 'owner'
           or not (pm.user_id = v_user
                   or o.is_owner
                   or pm.role_keys && v_restricted
                   or pg_catalog.lower(u.email) = any (v_offered))
    from public.project_member as pm
    join public.app_user as u on u.id = pm.user_id
   cross join lateral (
     select public.app_is_account_owner(p_user => pm.user_id, p_account => pm.account_id)
       as is_owner offset 0) as o
   where pm.project_id = p_project_id
   order by 3, 1;
end
$fn$;

revoke all on function app_project_members(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_project_members(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;

-- Sets the roles and the party of a member; an inactive one becomes active again (decision 0013
-- §7), so the roles are always chosen anew and checked against the current definition. In this
-- order: 'not_found' (no such member here), 'project_archived', 'setup_pending'; for a manager
-- 'person_removed' (only an owner takes back whom an owner took out of the company account) and
-- what app_member_touchable says; 'state_changed'; then app_role_check. Only an active owner of the
-- account may be without a party. The rest is in app_member_activate.
--
-- p_expect_active is whether the caller saw the member as active. If that is no longer so under the
-- locks, nothing is written: a form opened before somebody else took the person out would otherwise
-- take them back without anybody having decided it.
create function app_project_member_set(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                       p_member_id pg_catalog.uuid,
                                       p_role_keys pg_catalog.text[], p_party_id pg_catalog.uuid,
                                       p_expect_active pg_catalog.bool)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_person pg_catalog.uuid;
  v_active pg_catalog.bool;
  v_outcome pg_catalog.text;
  v_keys pg_catalog.text[];
begin
  if p_member_id is null then
    raise exception 'app: invalid argument p_member_id' using errcode = 'QK010';
  end if;
  if p_expect_active is null then
    raise exception 'app: invalid argument p_expect_active' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;

  select pm.user_id, pm.active into v_person, v_active
    from public.project_member as pm
   where pm.id = p_member_id and pm.project_id = p_project_id;
  if not found then
    return query select 'not_found'::pg_catalog.text;
    return;
  end if;
  if v_at.project_status <> 'active' then
    return query select 'project_archived'::pg_catalog.text;
    return;
  end if;
  if not v_at.has_definition then
    return query select 'setup_pending'::pg_catalog.text;
    return;
  end if;

  if v_at.level <> 'owner'
     and public.app_person_is_removed(p_user => v_person, p_account => v_at.account_id) then
    return query select 'person_removed'::pg_catalog.text;
    return;
  end if;
  v_outcome := public.app_member_touchable(p_actor => v_at.user_id, p_level => v_at.level,
                                           p_project_id => p_project_id, p_user => v_person);
  if v_outcome <> 'ok' then
    return query select v_outcome;
    return;
  end if;
  if v_active <> p_expect_active then
    return query select 'state_changed'::pg_catalog.text;
    return;
  end if;
  select c.outcome, c.role_keys into v_outcome, v_keys
    from public.app_role_check(
      p_project_id => p_project_id, p_role_keys => p_role_keys, p_party_id => p_party_id,
      p_level => v_at.level,
      p_party_required => not public.app_is_account_owner(p_user => v_person,
                                                          p_account => v_at.account_id)) as c;
  if v_outcome <> 'ok' then
    return query select v_outcome;
    return;
  end if;

  perform public.app_member_activate(
    p_project_id => p_project_id, p_user => v_person, p_role_keys => v_keys,
    p_party_id => p_party_id, p_actor => v_at.user_id,
    p_action => case when v_active then 'member_changed' else 'member_reactivated' end);
  return query select 'updated'::pg_catalog.text;
end
$fn$;

revoke all on function app_project_member_set(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text[], pg_catalog.uuid, pg_catalog.bool) from public;
grant execute on function app_project_member_set(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid, pg_catalog.text[], pg_catalog.uuid, pg_catalog.bool) to qualitek_app_access;

-- Ends a person's membership of this project (decision 0013 §7). Roles and party stay in the row, so
-- what the person was can still be read. The unclosed invitations of this project to their address
-- and by them are withdrawn with it. Also in an archived project and before an installation: it only
-- takes access away. Repeated: 'deactivated' again; a member who was inactive already is not
-- written, but invitations opened since are withdrawn, which is why a manager is asked about them
-- here too ('role_not_allowed' while an owner's offer of a restricted role waits).
create function app_project_member_deactivate(p_token_hash pg_catalog.bytea,
                                              p_project_id pg_catalog.uuid,
                                              p_member_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_old public.project_member%rowtype;
  v_outcome pg_catalog.text;
begin
  if p_member_id is null then
    raise exception 'app: invalid argument p_member_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;

  select * into v_old from public.project_member as pm
   where pm.id = p_member_id and pm.project_id = p_project_id;
  if not found then
    return query select 'not_found'::pg_catalog.text;
    return;
  end if;
  v_outcome := public.app_member_touchable(p_actor => v_at.user_id, p_level => v_at.level,
                                           p_project_id => p_project_id, p_user => v_old.user_id);
  if v_outcome <> 'ok' then
    return query select v_outcome;
    return;
  end if;

  if v_old.active then
    update public.project_member as pm set active = false where pm.id = v_old.id;
    perform public.app_people_log(
      p_project_id, v_at.user_id, 'project_member:' || v_old.id, 'member_deactivated',
      public.app_member_detail(v_old.role_keys, v_old.party_id, true),
      public.app_member_detail(v_old.role_keys, v_old.party_id, false), null);
  end if;
  perform public.app_invitations_withdraw(
    p_project_ids => array[p_project_id],
    p_email => (select u.email from public.app_user as u where u.id = v_old.user_id),
    p_sender => v_old.user_id, p_actor => v_at.user_id, p_event_id => null);

  return query select 'deactivated'::pg_catalog.text;
end
$fn$;

revoke all on function app_project_member_deactivate(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) from public;
grant execute on function app_project_member_deactivate(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) to qualitek_app_access;

-- An active owner of the account gives themselves a role in a project they are not in, or not any
-- more (decision 0013 §7). Nobody else can be added this way: it takes no person. 'forbidden' for a
-- manager. A party is only needed if a role needs one. An active member is 'already_member', with
-- or without roles; app_project_member_set changes those.
create function app_project_join(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                 p_role_keys pg_catalog.text[], p_party_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_outcome pg_catalog.text;
  v_keys pg_catalog.text[];
begin
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;
  if v_at.level <> 'owner' then
    return query select 'forbidden'::pg_catalog.text;
    return;
  end if;
  if exists (select 1 from public.project_member as pm
              where pm.project_id = p_project_id and pm.user_id = v_at.user_id and pm.active) then
    return query select 'already_member'::pg_catalog.text;
    return;
  end if;
  if v_at.project_status <> 'active' then
    return query select 'project_archived'::pg_catalog.text;
    return;
  end if;
  if not v_at.has_definition then
    return query select 'setup_pending'::pg_catalog.text;
    return;
  end if;
  select c.outcome, c.role_keys into v_outcome, v_keys
    from public.app_role_check(p_project_id => p_project_id, p_role_keys => p_role_keys,
                               p_party_id => p_party_id, p_level => v_at.level,
                               p_party_required => false) as c;
  if v_outcome <> 'ok' then
    return query select v_outcome;
    return;
  end if;

  perform public.app_member_activate(
    p_project_id => p_project_id, p_user => v_at.user_id, p_role_keys => v_keys,
    p_party_id => p_party_id, p_actor => v_at.user_id, p_action => 'member_joined');
  return query select 'joined'::pg_catalog.text;
end
$fn$;

revoke all on function app_project_join(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text[],
  pg_catalog.uuid) from public;
grant execute on function app_project_join(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text[],
  pg_catalog.uuid) to qualitek_app_access;

-- 3. The people of a company account.

-- Everybody with a row in the account or in one of its projects, ended ones included: exactly the
-- people app_account_person_remove accepts. Only for an active owner, whatever the account's status;
-- no row for anybody else. Writes nothing, locks nothing.
--   active            an active owner, or an active member of at least one of the projects
--   open_invitations  how many invitations a removal would withdraw now: to the person's address
--                     and by them, in all of the account's projects, one that is both counted once
--   projects          [{ id, name, active, party: { id, name, kind } | null,
--                        roles: [{ key, label }], sole_manager }] by name; label is null for a role
--                     the definition no longer has; sole_manager: nobody else in the project is an
--                     active member with a restricted role
create function app_account_people(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid)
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
  -- Each definition is read once, not once per member.
  with places as materialized (
    select p.id, p.name, d.labels, d.restricted
      from public.project as p
     cross join lateral (
       select pg_catalog.jsonb_object_agg(r.key, r.role -> 'label') as labels,
              pg_catalog.array_agg(r.key) filter (where public.app_role_is_restricted(r.role))
                as restricted
         from pg_catalog.jsonb_each(public.app_definition_roles(p.id)) as r(key, role)) as d
     where p.account_id = p_account_id
  ), members as materialized (
    select pm.user_id, pm.project_id, pm.role_keys, pm.party_id, pm.active, pl.name, pl.labels,
           pm.active and coalesce(pm.role_keys && pl.restricted, false) as manages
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

revoke all on function app_account_people(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_account_people(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;

-- Takes a person out of the company account (decision 0013 §1): the membership of the account and
-- those of all its projects, archived ones included, end together, and the unclosed invitations of
-- these projects to them and by them are withdrawn. Other accounts are not touched. Only an owner
-- may, whatever the account's status, also themselves; 'last_owner' for the only active one.
-- 'person_not_found' for anybody app_account_people does not list. projects and invitations count
-- what was ended and withdrawn.
--
-- 'person_removed' is written last: until an owner takes the person back ('person_restored'), no
-- manager can. If they were an active owner, 'owner_removed' is written before it, or the end of the
-- ownership would be found nowhere. All operations carry the id of the 'person_removed' event.
-- Repeated with nothing left to end, the answer is 'removed' with zeros and nothing is written.
--
-- Locks: the account FOR NO KEY UPDATE (app_account_owner_lock), then the projects where something
-- ends, in the order of their ids (§10). Every other function that writes members or invitations
-- holds the account FOR SHARE or stronger, so the set cannot change once the account is locked.
create function app_account_person_remove(p_token_hash pg_catalog.bytea,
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

revoke all on function app_account_person_remove(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) from public;
grant execute on function app_account_person_remove(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) to qualitek_app_access;

-- 4. An owner is not made of somebody who was taken out of the company account.

-- 0012, with one more condition: 'person_not_found' for a person an owner took out and none took
-- back, asked under the lock. Ownership does not take them back by itself: they come back through a
-- project ('person_restored') and can be made an owner then.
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
