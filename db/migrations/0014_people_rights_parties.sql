-- Who may manage the people of a project, which roles they may give, and the first functions that
-- use it: level, role list, parties (decision 0013 §1, §3, §4, §9, §10, §11; İş 3d-2a). The tables
-- are in 0013; members and invitations get their functions in later files, on the helpers here.
--
-- The functions follow the rules at the top of 0008: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, invalid arguments raise QK010 naming the
-- argument, writers raise QK012 outside READ COMMITTED. They run as the owner, who bypasses row
-- level security, so every query filters by the project and by the user found from the session
-- token hash.
--
-- The rule until step rights exist (İş 4) replaces it: the level and the roles are read from the
-- project's current definition by their fields, never by a role's name (rule 1). The helpers in
-- sections 1 to 3 cannot be run by the application. None of them checks who is asking; the
-- function that calls them does, with app_people_lock. Several take more than one id of the same
-- type, and two swapped ids raise no error: call them with named arguments (p_user => v_user).

-- 1. What the current definition says about roles.

-- The roles object of the project's current definition; an empty object when the project has none.
create function app_definition_roles(p_project_id pg_catalog.uuid)
returns pg_catalog.jsonb
language sql stable
set search_path = ''
as $fn$
  select coalesce(
    (select v.document -> 'roles'
       from public.project as p
       join public.definition_version as v on v.id = p.current_definition_id
                                          and v.project_id = p.id
      where p.id = p_project_id
        and pg_catalog.jsonb_typeof(v.document -> 'roles') = 'object'),
    '{}'::pg_catalog.jsonb)
$fn$;

revoke all on function app_definition_roles(pg_catalog.uuid) from public;

-- Whether a role gives power over the project itself: it changes the definition, spends on AI or
-- manages users. Only an account owner gives or takes such a role. Written so that a missing or
-- unexpected value counts as power ("is distinct from", never "<>", which is null for a missing
-- field); only a missing manage_users, which the schema leaves optional, means "no".
create function app_role_is_restricted(p_role pg_catalog.jsonb)
returns pg_catalog.bool
language sql immutable
set search_path = ''
as $fn$
  select (p_role -> 'definition' in ('"none"'::pg_catalog.jsonb, '"view"'::pg_catalog.jsonb))
           is not true
      or p_role -> 'ai_spend' is distinct from 'false'::pg_catalog.jsonb
      or coalesce(p_role -> 'manage_users', 'false'::pg_catalog.jsonb)
           is distinct from 'false'::pg_catalog.jsonb
$fn$;

revoke all on function app_role_is_restricted(pg_catalog.jsonb) from public;

-- Whether one of these roles is restricted in the project's current definition. A role the
-- definition no longer has gives nothing and does not count.
create function app_roles_restricted(p_project_id pg_catalog.uuid, p_role_keys pg_catalog.text[])
returns pg_catalog.bool
language sql stable
set search_path = ''
as $fn$
  select exists (
    select 1
      from pg_catalog.jsonb_each(public.app_definition_roles(p_project_id)) as r(key, role)
     where r.key = any (p_role_keys)
       and public.app_role_is_restricted(r.role))
$fn$;

revoke all on function app_roles_restricted(pg_catalog.uuid, pg_catalog.text[]) from public;

-- 2. Persons.

-- What the person may do with the people of the project: 'owner' for an active owner of its
-- account; 'manager' for an active member with a role whose manage_users is true and whose
-- party_scope is "all" (compared as JSON, so "true" is not true); otherwise null, which is also the
-- answer for every project of an account that is not active.
create function app_people_level(p_user pg_catalog.uuid, p_project_id pg_catalog.uuid)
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
                and r.role -> 'party_scope' = '"all"'::pg_catalog.jsonb) then 'manager'
         end
    from public.project as p
    join public.account as a on a.id = p.account_id
   where p.id = p_project_id
     and a.status = 'active'
$fn$;

revoke all on function app_people_level(pg_catalog.uuid, pg_catalog.uuid) from public;

-- Whether an account owner took this person out of the company account and no owner took them back
-- (decision 0013 §1). Of the two events that say so the last one decides; becoming or ceasing to
-- be an owner says nothing about it. "Last" is seq: created_at is the start of a transaction that
-- may have waited.
create function app_person_is_removed(p_user pg_catalog.uuid, p_account pg_catalog.uuid)
returns pg_catalog.bool
language sql stable
set search_path = ''
as $fn$
  select coalesce(
    (select e.action = 'person_removed'
       from public.account_member_event as e
      where e.account_id = p_account
        and e.user_id = p_user
        and e.action in ('person_removed', 'person_restored')
      order by e.seq desc
      limit 1),
    false)
$fn$;

revoke all on function app_person_is_removed(pg_catalog.uuid, pg_catalog.uuid) from public;

-- Whether a usable invitation (neither closed nor expired) with a restricted role waits for this
-- address in the project; spaces around it do not matter. Asked by address and not by person:
-- the address may belong to nobody yet. A function that opens an invitation for a manager asks this
-- itself before it withdraws the old one ('role_not_allowed'); app_member_touchable asks it for
-- somebody who has an account.
create function app_restricted_invitation_waits(p_project_id pg_catalog.uuid,
                                                p_email pg_catalog.text)
returns pg_catalog.bool
language sql stable
set search_path = ''
as $fn$
  select exists (select 1 from public.invitation as i
                  where i.project_id = p_project_id
                    and pg_catalog.lower(i.email) = pg_catalog.lower(pg_catalog.btrim(p_email))
                    and i.accepted_at is null
                    and i.revoked_at is null
                    and i.expires_at > pg_catalog.now()
                    and public.app_roles_restricted(p_project_id, i.role_keys))
$fn$;

revoke all on function app_restricted_invitation_waits(pg_catalog.uuid, pg_catalog.text)
  from public;

-- Whether p_actor, whose level the caller found, may change the membership of p_user in the
-- project (decision 0013 §3): 'ok', or the answer to give. An owner may change everybody. A
-- manager may not change themselves, an active owner of the account, or somebody with a restricted
-- role, an inactive membership's old roles included ('forbidden'); nor somebody for whom a usable
-- invitation with a restricted role waits, because the change would withdraw what an owner offered
-- ('role_not_allowed'). Anybody without a level, and a project that does not exist: 'forbidden'.
--
-- Asked only about somebody who has a membership row in this project, active or not. It does not
-- check that: for an owner of the account who has none it says 'forbidden', and that answer would
-- tell a manager whose address it is. It does not look at app_person_is_removed. Not for lists: one
-- call per member took about half a second for 500 members; a list works the restricted roles out
-- once and a test compares it with this function.
create function app_member_touchable(p_actor pg_catalog.uuid, p_level pg_catalog.text,
                                     p_project_id pg_catalog.uuid, p_user pg_catalog.uuid)
returns pg_catalog.text
language sql stable
set search_path = ''
as $fn$
  select case
           when not exists (select 1 from public.project as p where p.id = p_project_id)
             then 'forbidden'
           when p_level = 'owner' then 'ok'
           when p_level is distinct from 'manager' or (p_user = p_actor) is not false then 'forbidden'
           when exists (select 1 from public.project as p
                         where p.id = p_project_id
                           and public.app_is_account_owner(p_user, p.account_id)) then 'forbidden'
           when exists (select 1 from public.project_member as pm
                         where pm.project_id = p_project_id
                           and pm.user_id = p_user
                           and public.app_roles_restricted(p_project_id, pm.role_keys))
             then 'forbidden'
           when public.app_restricted_invitation_waits(
                  p_project_id, (select u.email from public.app_user as u where u.id = p_user))
             then 'role_not_allowed'
           else 'ok'
         end
$fn$;

revoke all on function app_member_touchable(pg_catalog.uuid, pg_catalog.text, pg_catalog.uuid,
  pg_catalog.uuid) from public;

-- 3. The steps the writing functions share.

-- Whether these roles can be given together, for this party, by somebody of this level (decision
-- 0013 §3). outcome is 'ok' with the roles sorted in byte order, the form that is stored; otherwise
-- the first rule broken, alone:
--   role_unknown      not 1 to 10 different roles of the current definition
--   role_not_allowed  a restricted role, and the level is not 'owner'
--   party_required    no party, and either it is required or a role does not see all parties
--   party_unknown     the party is not one of this project
--   party_mismatch    a role is meant for another kind of party; without a party (an owner's own
--                     roles), two roles are meant for different kinds: nobody works for both sides
-- In a project without a definition every role is unknown: the caller answers 'setup_pending'
-- (has_definition of app_people_lock) before it asks this.
create function app_role_check(p_project_id pg_catalog.uuid, p_role_keys pg_catalog.text[],
                               p_party_id pg_catalog.uuid, p_level pg_catalog.text,
                               p_party_required pg_catalog.bool)
returns table (outcome pg_catalog.text, role_keys pg_catalog.text[])
language plpgsql stable
set search_path = ''
as $fn$
declare
  c_any constant pg_catalog.jsonb := '"any"';
  v_roles pg_catalog.jsonb := public.app_definition_roles(p_project_id);
  v_keys pg_catalog.text[];
  v_kinds pg_catalog.jsonb[];
  v_kind pg_catalog.text;
  v_problem pg_catalog.text;
begin
  -- Repeated and null keys make fewer different keys than there are elements.
  select pg_catalog.array_agg(k.key order by k.key collate pg_catalog."C") into v_keys
    from pg_catalog.unnest(p_role_keys) as k(key);
  if v_keys is null
     or pg_catalog.cardinality(v_keys) > 10
     or (select pg_catalog.count(distinct k.key) from pg_catalog.unnest(v_keys) as k(key))
        <> pg_catalog.cardinality(v_keys)
     or not v_roles ?& v_keys then
    return query select 'role_unknown'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  if p_level is distinct from 'owner'
     and (p_level is distinct from 'manager'
          or exists (select 1 from pg_catalog.unnest(v_keys) as k(key)
                      where public.app_role_is_restricted(v_roles -> k.key))) then
    return query select 'role_not_allowed'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  -- The kinds of party the roles are meant for; a role without the field is for any.
  select pg_catalog.array_agg(distinct v_roles -> k.key -> 'party_kind') into v_kinds
    from pg_catalog.unnest(v_keys) as k(key)
   where coalesce(v_roles -> k.key -> 'party_kind', c_any) <> c_any;

  if p_party_id is null then
    v_problem := case
      when p_party_required is not false
           or exists (select 1 from pg_catalog.unnest(v_keys) as k(key)
                       where v_roles -> k.key -> 'party_scope'
                             is distinct from '"all"'::pg_catalog.jsonb) then 'party_required'
      when pg_catalog.cardinality(v_kinds) > 1 then 'party_mismatch'
    end;
  else
    select pt.kind into v_kind
      from public.party as pt where pt.id = p_party_id and pt.project_id = p_project_id;
    v_problem := case
      when not found then 'party_unknown'
      when not v_kinds <@ array[pg_catalog.to_jsonb(v_kind)] then 'party_mismatch'
    end;
  end if;
  if v_problem is not null then
    return query select v_problem, null::pg_catalog.text[];
    return;
  end if;

  return query select 'ok'::pg_catalog.text, v_keys;
end
$fn$;

revoke all on function app_role_check(pg_catalog.uuid, pg_catalog.text[], pg_catalog.uuid,
  pg_catalog.text, pg_catalog.bool) from public;

-- The check and the locks of every function that changes parties, invitations or members of one
-- project. outcome is 'locked' for a person with a level, together with what is true under the
-- locks; otherwise the answer to give, alone: 'not_authenticated'; 'not_found' for a project the
-- person does not see (no such project, account not active, not theirs); 'forbidden' for a member
-- without a level. What the level or the project's state forbids is the caller's to say.
--
-- Twice, as in app_project_install_owner: first without a lock, so a caller refused there locks
-- nothing and waits for nothing; then under the locks. The account row first (FOR SHARE: a person
-- is being taken out of the company, or the account suspended, under FOR NO KEY UPDATE), then the
-- project row (FOR NO KEY UPDATE: conflicts with the undoing of an installation, which looks for
-- parties, invitations and members, and puts these functions in one queue per project). Never
-- call it together with app_account_owner_lock: the account lock would be raised (§10).
create function app_people_lock(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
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

revoke all on function app_people_lock(pg_catalog.bytea, pg_catalog.uuid) from public;

-- Writes the operation a change of a party, an invitation or a membership belongs to (rule 5,
-- decision 0013 §11), in the transaction of the change. p_source_ref is 'party:<id>',
-- 'invitation:<id>' or 'project_member:<id>'; p_before and p_after hold role keys, party id and
-- active, or the name and kind of a party; never the name or the address of a person. p_event_id
-- ties the operations of one removal from the company account together; null otherwise. Raises
-- QK010 when there is no such project: a change is never kept without its operation.
create function app_people_log(p_project_id pg_catalog.uuid, p_actor pg_catalog.uuid,
                               p_source_ref pg_catalog.text, p_action pg_catalog.text,
                               p_before pg_catalog.jsonb, p_after pg_catalog.jsonb,
                               p_event_id pg_catalog.uuid)
returns void
language plpgsql volatile
set search_path = ''
as $fn$
begin
  insert into public.operation (account_id, project_id, kind, actor_id, source_ref, detail,
                                created_by)
  select p.account_id, p.id, 'membership', p_actor, p_source_ref,
         pg_catalog.jsonb_build_object('action', p_action, 'before', p_before, 'after', p_after)
           || case when p_event_id is null then '{}'::pg_catalog.jsonb
                   else pg_catalog.jsonb_build_object('event_id', p_event_id) end,
         p_actor
    from public.project as p where p.id = p_project_id;
  if not found then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
end
$fn$;

revoke all on function app_people_log(pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text,
  pg_catalog.text, pg_catalog.jsonb, pg_catalog.jsonb, pg_catalog.uuid) from public;

-- Withdraws the invitations of these projects that were sent to p_email or by p_sender (either may
-- be null) and are neither accepted nor withdrawn, expired ones included, and returns how many;
-- one that matches both ways counts once. One whose address was hidden stays as it is: its row is
-- frozen, and a person must still be removable. Each withdrawal is logged as an operation of
-- p_actor. The caller holds the locks of all these projects and has checked what p_actor may do:
-- this function withdraws an owner's invitation to a restricted role for anybody. Before a manager
-- is the actor, app_member_touchable (a person) or app_restricted_invitation_waits (an address) has
-- said that none waits. p_sender is whose invitations go, p_actor who withdraws them.
create function app_invitations_withdraw(p_project_ids pg_catalog.uuid[],
                                         p_email pg_catalog.text, p_sender pg_catalog.uuid,
                                         p_actor pg_catalog.uuid, p_event_id pg_catalog.uuid)
returns pg_catalog.int4
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_row pg_catalog.record;
  v_count pg_catalog.int4 := 0;
begin
  for v_row in
    update public.invitation as i
       set revoked_at = pg_catalog.now(), revoked_by = p_actor
     where i.project_id = any (p_project_ids)
       and i.accepted_at is null
       and i.revoked_at is null
       and i.email_hidden_at is null
       and (pg_catalog.lower(i.email) = pg_catalog.lower(p_email) or i.created_by = p_sender)
    returning i.id, i.project_id, i.role_keys, i.party_id
  loop
    perform public.app_people_log(
      v_row.project_id, p_actor, 'invitation:' || v_row.id, 'invitation_revoked',
      pg_catalog.jsonb_build_object('role_keys', v_row.role_keys, 'party_id', v_row.party_id),
      null, p_event_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$fn$;

revoke all on function app_invitations_withdraw(pg_catalog.uuid[], pg_catalog.text,
  pg_catalog.uuid, pg_catalog.uuid, pg_catalog.uuid) from public;

-- 4. The functions of the application.

-- The session user's level in the project: 'owner', 'manager' or null (app_people_level). Null for
-- an invalid session and for a project that does not exist, too.
create function app_project_people_level(p_token_hash pg_catalog.bytea,
                                         p_project_id pg_catalog.uuid)
returns pg_catalog.text
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  return public.app_people_level(public.app_session_user_id(p_token_hash), p_project_id);
end
$fn$;

revoke all on function app_project_people_level(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_project_people_level(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;

-- The roles of the current definition for somebody with a level; no row for anybody else.
-- needs_party: the role is only given together with a party; sees_all: it sees the records of
-- every party, the opposite. assignable: the caller may give it; app_role_check says the same.
create function app_project_roles(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (role_key pg_catalog.text, label pg_catalog.jsonb, party_kind pg_catalog.text,
               needs_party pg_catalog.bool, sees_all pg_catalog.bool, restricted pg_catalog.bool,
               assignable pg_catalog.bool)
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
         not s.sees_all, s.sees_all, s.restricted, v_level = 'owner' or not s.restricted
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

-- The name and the kind of a party as arguments: the name trimmed of ASCII spaces, or QK010.
create function app_party_args(p_name pg_catalog.text, p_kind pg_catalog.text)
returns pg_catalog.text
language plpgsql immutable
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text := pg_catalog.btrim(p_name, ' ');
begin
  if not public.qualitek_label_ok(v_name, 120) then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;
  if (p_kind in ('main_contractor', 'subcontractor', 'client', 'third_party')) is not true then
    raise exception 'app: invalid argument p_kind' using errcode = 'QK010';
  end if;
  return v_name;
end
$fn$;

revoke all on function app_party_args(pg_catalog.text, pg_catalog.text) from public;

-- Adds a party to the project (decision 0013 §4). The id is made by the client, once per form: the
-- same person repeating the same party is 'replayed', any other use of a known id 'conflict', and
-- both are decided before the other rules. Only in a project with a definition ('setup_pending'):
-- a party stops the undoing of the installation for good. At most 200 ('limit_reached'), counted
-- under the project's lock. The name is trimmed of ASCII spaces and unique as written. The key has
-- no meaning and is nobody's to choose.
create function app_party_add(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                              p_party_id pg_catalog.uuid, p_name pg_catalog.text,
                              p_kind pg_catalog.text)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text;
  v_at pg_catalog.record;
  v_party public.party%rowtype;
begin
  if p_party_id is null then
    raise exception 'app: invalid argument p_party_id' using errcode = 'QK010';
  end if;
  v_name := public.app_party_args(p_name, p_kind);
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;

  select * into v_party from public.party as pt where pt.id = p_party_id;
  if found then
    return query
    select case when v_party.project_id = p_project_id and v_party.created_by = v_at.user_id
                     and v_party.name = v_name and v_party.kind = p_kind
                then 'replayed' else 'conflict' end::pg_catalog.text;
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
  if (select pg_catalog.count(*) from public.party as pt
       where pt.project_id = p_project_id) >= 200 then
    return query select 'limit_reached'::pg_catalog.text;
    return;
  end if;
  if exists (select 1 from public.party as pt
              where pt.project_id = p_project_id and pt.name = v_name) then
    return query select 'name_taken'::pg_catalog.text;
    return;
  end if;

  -- The same id in another project at the same moment (another lock) ends in the primary key.
  insert into public.party (id, account_id, project_id, key, name, kind, created_by)
  values (p_party_id, v_at.account_id, p_project_id,
          'p' || pg_catalog.replace(p_party_id::pg_catalog.text, '-', ''), v_name, p_kind,
          v_at.user_id)
  on conflict (id) do nothing;
  if not found then
    return query select 'conflict'::pg_catalog.text;
    return;
  end if;
  perform public.app_people_log(p_project_id, v_at.user_id, 'party:' || p_party_id, 'party_added',
    null, pg_catalog.jsonb_build_object('name', v_name, 'kind', p_kind), null);

  return query select 'created'::pg_catalog.text;
end
$fn$;

revoke all on function app_party_add(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text) from public;
grant execute on function app_party_add(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text) to qualitek_app_access;

-- Changes a party's name, and its kind as long as nothing uses the party ('party_in_use', decision
-- 0013 §4): roles were given and records are shared out by the kind. In use means any row that
-- points at it, inactive members, closed invitations and deleted records included; these are the
-- five tables with a foreign key to party, and a test compares the two. The last two tables have
-- no index for this question and are read as a whole; it is asked only when an otherwise unused
-- party changes its kind. The name stays unique in the project ('name_taken'). A call that changes
-- nothing is 'updated' and writes nothing.
create function app_party_update(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                 p_party_id pg_catalog.uuid, p_name pg_catalog.text,
                                 p_kind pg_catalog.text)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text;
  v_at pg_catalog.record;
  v_old public.party%rowtype;
begin
  if p_party_id is null then
    raise exception 'app: invalid argument p_party_id' using errcode = 'QK010';
  end if;
  v_name := public.app_party_args(p_name, p_kind);
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;

  select * into v_old from public.party as pt
   where pt.id = p_party_id and pt.project_id = p_project_id;
  if not found then
    return query select 'not_found'::pg_catalog.text;
    return;
  end if;
  if v_at.project_status <> 'active' then
    return query select 'project_archived'::pg_catalog.text;
    return;
  end if;
  if v_old.name = v_name and v_old.kind = p_kind then
    return query select 'updated'::pg_catalog.text;
    return;
  end if;

  if v_old.kind <> p_kind
     and (exists (select 1 from public.project_member as pm
                   where pm.project_id = p_project_id and pm.party_id = p_party_id)
          or exists (select 1 from public.invitation as i
                      where i.project_id = p_project_id and i.party_id = p_party_id)
          or exists (select 1 from public.record as rc
                      where rc.project_id = p_project_id and rc.party_id = p_party_id)
          or exists (select 1 from public.step_point as sp
                      where sp.project_id = p_project_id and sp.party_id = p_party_id)
          or exists (select 1 from public.state_history as sh
                      where sh.project_id = p_project_id and sh.held_by_party_id = p_party_id))
  then
    return query select 'party_in_use'::pg_catalog.text;
    return;
  end if;
  if exists (select 1 from public.party as pt
              where pt.project_id = p_project_id and pt.name = v_name and pt.id <> p_party_id) then
    return query select 'name_taken'::pg_catalog.text;
    return;
  end if;

  update public.party as pt set name = v_name, kind = p_kind
   where pt.id = p_party_id and pt.project_id = p_project_id;
  perform public.app_people_log(p_project_id, v_at.user_id, 'party:' || p_party_id, 'party_changed',
    pg_catalog.jsonb_build_object('name', v_old.name, 'kind', v_old.kind),
    pg_catalog.jsonb_build_object('name', v_name, 'kind', p_kind), null);

  return query select 'updated'::pg_catalog.text;
end
$fn$;

revoke all on function app_party_update(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text) from public;
grant execute on function app_party_update(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.text) to qualitek_app_access;
