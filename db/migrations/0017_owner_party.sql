-- An account owner who takes a role of another side names the party they take it for (decision
-- 0014, "Hesap sahibinin tarafı", karar 45; İş 4-0). Until now a party was only asked for a role
-- that does not see all parties, so an owner could act for the client with no party written.
--
-- One criterion, app_role_needs_party, read in three places: what may be given (app_role_check),
-- what the role list says about it (app_project_roles) and what such a role gives to a member
-- without a party (app_people_level: nothing). The three functions are the bodies of 0014 with
-- only that changed; the rest of what they answer and why is described there. "create or replace"
-- keeps the owner and the privileges. The functions that ask app_role_check change with it:
-- app_project_join and app_project_member_set. An invitation always had a party.
--
-- Rows written before stay as they are: which party was meant is not in the database. Such a
-- member is listed without a party, the role gives nothing, and the next change of the membership
-- asks for the party.

-- Whether a role is nothing without a party: it is meant for another side than the main
-- contractor, or it does not see all parties. A role for any party or for the main contractor works
-- without one: an installation gives its role to the owner before the project has a party
-- (app_project_install_roles). Written so that an unexpected value needs a party ("is distinct
-- from"); only a missing party_kind, which the schema leaves optional, means "any".
create function app_role_needs_party(p_role pg_catalog.jsonb)
returns pg_catalog.bool
language sql immutable
set search_path = ''
as $fn$
  select (coalesce(p_role -> 'party_kind', '"any"'::pg_catalog.jsonb)
            in ('"any"'::pg_catalog.jsonb, '"main_contractor"'::pg_catalog.jsonb)) is not true
      or p_role -> 'party_scope' is distinct from '"all"'::pg_catalog.jsonb
$fn$;

revoke all on function app_role_needs_party(pg_catalog.jsonb) from public;

-- As in 0014; in addition a role that needs a party makes nobody a manager while the membership
-- has none. It still counts as a restricted role (app_roles_restricted): a manager may not touch
-- who has it.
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
     and a.status = 'active'
$fn$;

-- As in 0014, with one rule wider and one gone:
--   party_required    no party, and either it is required or a role needs one
--                     (app_role_needs_party)
--   party_mismatch    a role is meant for another kind of party. Two roles for different sides
--                     without a party are 'party_required' now: one of them needs one
create or replace function app_role_check(p_project_id pg_catalog.uuid,
                                          p_role_keys pg_catalog.text[],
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
                       where public.app_role_needs_party(v_roles -> k.key)) then 'party_required'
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

-- As in 0014. needs_party: the role is only given together with a party (app_role_needs_party).
-- sees_all is no longer the opposite: a role of the client sees every party's records and needs a
-- party.
create or replace function app_project_roles(p_token_hash pg_catalog.bytea,
                                             p_project_id pg_catalog.uuid)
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
         public.app_role_needs_party(r.role), s.sees_all, s.restricted,
         v_level = 'owner' or not s.restricted
    from pg_catalog.jsonb_each(public.app_definition_roles(p_project_id)) as r(key, role)
   cross join lateral (
     select r.role -> 'party_scope' is not distinct from '"all"'::pg_catalog.jsonb as sees_all,
            public.app_role_is_restricted(r.role) as restricted) as s
   order by r.key collate pg_catalog."C";
end
$fn$;
