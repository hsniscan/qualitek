-- Whose a record is, as the row filter asks it (decision 0014 §8). A party is never looked for in
-- record.data: under row level security no index is used there.

-- 1. second_party_id is the derived copy of the second party field (party_access.field), as party_id is
-- of the first; one function of the engine writes both from data. created_party_id is the party of
-- the person at the moment they opened the record. It is a source, not a copy: nothing else holds
-- it, today's membership may already be another party's, and an automatic rule leaves it empty. It
-- is given with the INSERT and the application role may not update it. Records opened before this
-- migration keep it empty: a value made up for them would open them to a party that never did.
alter table record
  add column second_party_id uuid,
  add column created_party_id uuid,
  add foreign key (second_party_id, project_id) references party (id, project_id),
  add foreign key (created_party_id, project_id) references party (id, project_id);

grant update (second_party_id) on record to qualitek_app_access;

-- 2. From an operation to what it changed: the list of operations asks it for every row.
create index record_change_operation on record_change (operation_id);

-- 3. As in 0019; a record names a party in three columns now. "create or replace" keeps the owner and
-- the privileges.
create or replace function app_party_update(p_token_hash pg_catalog.bytea,
                                            p_project_id pg_catalog.uuid,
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
                      where rc.project_id = p_project_id
                        and (rc.party_id = p_party_id or rc.second_party_id = p_party_id
                             or rc.created_party_id = p_party_id))
          or exists (select 1 from public.step_instance as si
                      where si.project_id = p_project_id and si.decided_party_id = p_party_id)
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
