-- Adding a column to a table and taking it back (decision 0031 §5, §7; İş 6b-1). The people who may
-- change the roles change the tables as well: the same check and the same locks
-- (app_definition_editor_lock, 0020). What the column is and what its rows say is the server's; this
-- file keeps only what must hold even if the server is wrong:
--   - a change of a table is never put in force as one of the roles, and the other way round. A
--     manager may hide a new column from a role with power over the project, which the way of the
--     roles does not let them touch; so this way may do nothing but that;
--   - two versions differ by one field and by what naming it needs, and by nothing else: what is
--     allowed is listed, and all the rest of the definition must be equal;
--   - the new field is hidden, by name, from every role somebody of another company may have;
--   - a column into which anything was ever written is not taken back.
--
-- The functions follow the rules at the top of 0008. No package, table or role is named here (rule 1).

-- 1. What a patch is about. No row of before is touched: a decided patch is frozen, and none of those
-- there was about a table. Written once, on insert: the application has no right to update it.

alter table definition_patch add column about_table boolean not null default false;

-- 2. Whether anything was ever written into a field of the records of a type: also what was emptied
-- again, and in a record that lies in the bin. The history says it, not the value the record has now.
-- p_since: the moment the field was born, with its version. Nobody can name it before.
--
-- The question is narrow because the page asks it when it is opened, and the project waits while it
-- is asked under the lock: only the records written since are looked at. A minute more of them, for
-- two reasons. updated_at is the moment the transaction began that wrote last: one that began before
-- the version and waited for a lock can write a record whose new column was filled meanwhile, and
-- makes it look older than the version; no statement of the application waits that long. And the clock
-- may be set back a little; more than a minute is not noticed (decision 0031, "Bilinen sınırlar").
-- Of those records the whole history counts, whatever time it says: the id of the field was made at
-- random, so nothing in it can be older than the field, and changed_at is only as good as the clock.
--
-- Not SECURITY DEFINER: the application asks inside its scope and sees the records of its project
-- alone; the function below asks as the owner. The history is read once for all records together, by a
-- list of their ids (as in 0030): what many of them had changed lies side by side, and read record by
-- record the same pages were fetched again for each (10,000 records: 4.2 seconds, now 0.2). The list
-- stands inside the question and not in a variable: the database would see how long it is, and read
-- the history of every project from end to end instead.
create function app_column_is_written(p_project_id pg_catalog.uuid, p_type pg_catalog.text,
                                      p_field pg_catalog.text, p_since pg_catalog.timestamptz)
returns pg_catalog.bool
language plpgsql stable security invoker
set search_path = ''
as $fn$
begin
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_type is null then
    raise exception 'app: invalid argument p_type' using errcode = 'QK010';
  end if;
  if p_field is null then
    raise exception 'app: invalid argument p_field' using errcode = 'QK010';
  end if;
  if p_since is null then
    raise exception 'app: invalid argument p_since' using errcode = 'QK010';
  end if;
  return exists (
    select 1 from public.record_change as c
     where c.record_id = any (array(
             select r.id from public.record as r
              where r.project_id = p_project_id
                and r.type = p_type
                and r.updated_at >= p_since - '1 minute'::pg_catalog.interval))
       and c.project_id = p_project_id
       and c.path = p_field);
end
$fn$;

revoke all on function app_column_is_written(pg_catalog.uuid, pg_catalog.text, pg_catalog.text,
  pg_catalog.timestamptz) from public;
grant execute on function app_column_is_written(pg_catalog.uuid, pg_catalog.text, pg_catalog.text,
  pg_catalog.timestamptz) to qualitek_app_access;

-- 3. The one field the second definition has more than the first, or no row when the two differ by
-- anything else. Closed to the application. What may differ:
--   record_types.<type>.fields      the field: added in the project ("custom"), of one of the types
--                                   somebody may add, with nothing but a name and what its type needs
--                                   (libs/engine/src/tables/column.ts). No editable_by, no formula, no
--                                   default. The values are looked at as well: a name of 1 to 60 letters
--                                   in every language of the project and in no other, a unit that is
--                                   offered, 0 to 3 decimals, and happened only when it is true
--   views.<one table of the type>   the field, once, in columns, and at most once in filters
--   roles.<any>.hidden_fields       the field, under its own type
--   roles.<inside>.visible_fields   the same, only in a list that was there
-- The field is taken out of those places and what is left must be the first definition. A list of
-- hidden_fields or filters that is empty then and was not there before says the same as none. Not so
-- one of visible_fields: an empty one shows nothing, none shows everything.
--
-- No row either when the field is not hidden by name from every role that is not surely of the main
-- contractor and of the whole project (isOutsideRole in libs/engine/src/tables): also from one that
-- does not read the type, and from one whose visible_fields leave the field out, because that list may
-- be taken away later. Nor when such a list names it.
create function app_table_added_field(p_before pg_catalog.jsonb, p_after pg_catalog.jsonb)
returns table (type pg_catalog.text, field pg_catalog.text)
language plpgsql immutable
set search_path = ''
as $fn$
declare
  -- Taken out of the documents once: every look into one of them unpacks all of it.
  v_types_before pg_catalog.jsonb := p_before -> 'record_types';
  v_types pg_catalog.jsonb := p_after -> 'record_types';
  v_views_before pg_catalog.jsonb := p_before -> 'views';
  v_views pg_catalog.jsonb := p_after -> 'views';
  v_roles_before pg_catalog.jsonb := p_before -> 'roles';
  v_roles pg_catalog.jsonb := p_after -> 'roles';
  v_found pg_catalog.int8;
  v_type pg_catalog.text;
  v_field pg_catalog.text;
  v_def pg_catalog.jsonb;
  v_label pg_catalog.jsonb;
  v_languages pg_catalog.text[];
  v_kind pg_catalog.text;
  v_id pg_catalog.text;
  v_view pg_catalog.jsonb;
  v_role pg_catalog.jsonb;
  v_was pg_catalog.jsonb;
  v_list pg_catalog.jsonb;
  v_left pg_catalog.jsonb := '{}';
begin
  if (p_after - array['record_types', 'views', 'roles'])
       is distinct from (p_before - array['record_types', 'views', 'roles'])
     or pg_catalog.jsonb_typeof(v_types) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_views) is distinct from 'object'
     or pg_catalog.jsonb_typeof(v_roles) is distinct from 'object' then
    return;
  end if;

  -- The field.
  select pg_catalog.count(*), pg_catalog.min(t.key), pg_catalog.min(f.key)
    into v_found, v_type, v_field
    from pg_catalog.jsonb_each(v_types) as t(key, def)
   cross join lateral pg_catalog.jsonb_each(
     case when pg_catalog.jsonb_typeof(t.def -> 'fields') = 'object' then t.def -> 'fields' end)
     as f(key, def)
   where (v_types_before #> array[t.key, 'fields'] ? f.key) is not true;
  if v_found <> 1 then
    return;
  end if;
  v_def := v_types #> array[v_type, 'fields', v_field];
  v_kind := v_def ->> 'type';
  if v_field !~ '^field_[0-9a-f]{12}$'
     or v_def -> 'custom' is distinct from 'true'::pg_catalog.jsonb
     or (v_kind in ('text', 'number', 'date', 'boolean')) is not true
     or exists (select 1 from pg_catalog.jsonb_each(v_def) as k(key, value)
                 where not case k.key
                   when 'type' then true
                   when 'label' then true
                   when 'custom' then true
                   when 'unit' then v_kind = 'number'
                     and k.value in ('"mm"', '"in"', '"m"', '"kg"', '"°C"', '"bar"', '"%"')
                   when 'decimals' then v_kind = 'number' and k.value in ('0', '1', '2', '3')
                   when 'happened' then v_kind = 'date' and k.value = 'true'
                   else false
                 end)
     or (v_types #- array[v_type, 'fields', v_field]) is distinct from v_types_before then
    return;
  end if;

  -- Its name.
  v_label := v_def -> 'label';
  if pg_catalog.jsonb_typeof(v_label) is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_after #> '{project,languages}') is distinct from 'array' then
    return;
  end if;
  v_languages := array(
    select l.id from pg_catalog.jsonb_array_elements_text(p_after #> '{project,languages}') as l(id));
  if v_label = '{}'::pg_catalog.jsonb
     or not v_label ?& v_languages
     or v_label - v_languages <> '{}'::pg_catalog.jsonb
     or exists (select 1 from pg_catalog.jsonb_each(v_label) as l(language, name)
                 where pg_catalog.jsonb_typeof(l.name) <> 'string'
                    or pg_catalog.char_length(l.name #>> '{}') not between 1 and 60) then
    return;
  end if;

  -- The table.
  select pg_catalog.count(*), pg_catalog.min(v.key) into v_found, v_id
    from pg_catalog.jsonb_each(v_views) as v(key, def)
   where v.def -> 'columns' ? v_field;
  if v_found <> 1 then
    return;
  end if;
  v_view := v_views -> v_id;
  if v_view -> 'type' is distinct from '"grid"'::pg_catalog.jsonb
     or v_view ->> 'record_type' is distinct from v_type then
    return;
  end if;
  v_list := (v_view -> 'columns') - v_field;
  if pg_catalog.jsonb_array_length(v_list)
       <> pg_catalog.jsonb_array_length(v_view -> 'columns') - 1 then
    return;
  end if;
  v_view := pg_catalog.jsonb_set(v_view, array['columns'], v_list);
  if v_view -> 'filters' ? v_field then
    v_list := (v_view -> 'filters') - v_field;
    if pg_catalog.jsonb_array_length(v_list)
         <> pg_catalog.jsonb_array_length(v_view -> 'filters') - 1 then
      return;
    end if;
    v_view := case
      when v_list = '[]'::pg_catalog.jsonb and not v_views_before -> v_id ? 'filters'
        then v_view - 'filters'
      else pg_catalog.jsonb_set(v_view, array['filters'], v_list)
    end;
  end if;
  if pg_catalog.jsonb_set(v_views, array[v_id], v_view) is distinct from v_views_before then
    return;
  end if;

  -- The roles.
  for v_id, v_role in select r.key, r.role from pg_catalog.jsonb_each(v_roles) as r(key, role) loop
    if (v_role ->> 'party_scope' = 'all' and v_role ->> 'party_kind' = 'main_contractor')
         is not true
       and ((v_role #> array['hidden_fields', v_type] ? v_field) is not true
            or (v_role #> array['visible_fields', v_type] ? v_field) is true) then
      return;
    end if;
    v_was := v_roles_before -> v_id;
    v_list := v_role #> array['hidden_fields', v_type];
    if v_list ? v_field then
      v_list := v_list - v_field;
      v_role := case
        when v_list <> '[]'::pg_catalog.jsonb
             or v_was #> array['hidden_fields', v_type] is not null
          then pg_catalog.jsonb_set(v_role, array['hidden_fields', v_type], v_list)
        when (v_role -> 'hidden_fields') - v_type <> '{}'::pg_catalog.jsonb
             or v_was -> 'hidden_fields' is not null
          then v_role #- array['hidden_fields', v_type]
        else v_role - 'hidden_fields'
      end;
    end if;
    v_list := v_role #> array['visible_fields', v_type];
    if v_list ? v_field then
      v_role := pg_catalog.jsonb_set(v_role, array['visible_fields', v_type], v_list - v_field);
    end if;
    v_left := v_left || pg_catalog.jsonb_build_object(v_id, v_role);
  end loop;
  if v_left is distinct from v_roles_before then
    return;
  end if;

  type := v_type;
  field := v_field;
  return next;
end
$fn$;

revoke all on function app_table_added_field(pg_catalog.jsonb, pg_catalog.jsonb) from public;

-- 4. app_definition_activate as it was written in 0020, with one more condition on the patch and on
-- the one it takes back: neither is about a table. Without it a column could be taken back as a change
-- of roles, with whatever was written into it, and a change of roles could be made under that name.
create or replace function app_definition_activate(p_token_hash pg_catalog.bytea,
                                                   p_project_id pg_catalog.uuid,
                                                   p_patch_id pg_catalog.uuid,
                                                   p_move_to_role pg_catalog.text)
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
     and not dp.about_table
     and (dp.status = 'applied' and v.source = 'screen'
          or dp.status = 'reverted' and v.source = 'revert'
             and exists (select 1 from public.definition_patch as undone
                          where undone.id = dp.reverts_patch_id
                            and undone.project_id = dp.project_id
                            and undone.status = 'applied'
                            and undone.base_version_id is not null
                            and not undone.about_table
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

-- 5. Puts a column that was added, or the taking back of the last one, in force. 'activated', or
-- after the check of the person (app_definition_editor_lock), and then nothing is changed:
--   invalid_patch   anything of this is not so: the project is active; the patch is about a table, of
--                   this project, decided by the caller in this transaction (decided_at = now()), and
--                   starts from the current definition; its result is a version of this project on top
--                   of that one; it is 'applied' and the version a 'screen' one, or 'reverted', the
--                   version a 'revert' one and what it undoes is the applied change of a table that
--                   wrote the current definition. And the two definitions differ by one field alone
--                   (app_table_added_field); when it is taken back they change places, and it was the
--                   current definition that brought the field: the one before had none of that id
--   column_in_use   something was written into the column since it was added
-- Since when, the change that is taken back does not say by itself: the application writes its row, with
-- any time in it, and may write a second one about the same version. But whatever put the version in
-- force was decided at that very moment (decided_at = now(), here and in 0020), and that row can be
-- neither changed nor deleted. So the earliest of all patches with this result counts, whatever they say
-- they are: one that is made up can only make the question wider.
-- Not asked here, unlike in 0020: that a manager leaves the roles with power over the project as they
-- are. A new column is hidden from such a role as well when it is of another company, and nothing
-- else of a role can change.
create function app_definition_activate_table(p_token_hash pg_catalog.bytea,
                                              p_project_id pg_catalog.uuid,
                                              p_patch_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_patch pg_catalog.record;
  v_added pg_catalog.record;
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

  select dp.result_version_id, dp.status, b.document as before, v.document as after,
         (select pg_catalog.min(w.decided_at) from public.definition_patch as w
           where w.project_id = dp.project_id
             and w.result_version_id = dp.base_version_id) as added_at,
         b.parent_id as before_id
    into v_patch
    from public.definition_patch as dp
    join public.definition_version as v on v.id = dp.result_version_id
                                       and v.project_id = dp.project_id
                                       and v.parent_id = dp.base_version_id
    join public.definition_version as b on b.id = dp.base_version_id
                                       and b.project_id = dp.project_id
    left join public.definition_patch as undone on undone.id = dp.reverts_patch_id
                                               and undone.project_id = dp.project_id
                                               and undone.status = 'applied'
                                               and undone.about_table
                                               and undone.base_version_id is not null
                                               and undone.result_version_id = dp.base_version_id
   where dp.id = p_patch_id
     and dp.project_id = p_project_id
     and dp.decided_by = v_at.user_id
     and dp.decided_at = pg_catalog.now()
     and dp.base_version_id = v_at.current_definition_id
     and dp.about_table
     and (dp.status = 'applied' and v.source = 'screen'
          or dp.status = 'reverted' and v.source = 'revert' and undone.id is not null);
  if not found or v_at.project_status <> 'active' then
    outcome := 'invalid_patch';
    return next;
    return;
  end if;

  if v_patch.status = 'applied' then
    select * into v_added from public.app_table_added_field(v_patch.before, v_patch.after);
  else
    select * into v_added from public.app_table_added_field(v_patch.after, v_patch.before);
  end if;
  outcome := case
    when not found then 'invalid_patch'
    when v_patch.status = 'reverted'
         and exists (select 1 from public.definition_version as v
                      where v.id = v_patch.before_id
                        and v.project_id = p_project_id
                        and v.document #> array['record_types', v_added.type, 'fields']
                              ? v_added.field) then 'invalid_patch'
    when v_patch.status = 'reverted'
         and public.app_column_is_written(
               p_project_id => p_project_id, p_type => v_added.type, p_field => v_added.field,
               p_since => v_patch.added_at) then 'column_in_use'
    else 'activated'
  end;
  if outcome = 'activated' then
    update public.project as p set current_definition_id = v_patch.result_version_id
     where p.id = p_project_id;
  end if;
  return next;
end
$fn$;

revoke all on function app_definition_activate_table(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) from public;
grant execute on function app_definition_activate_table(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) to qualitek_app_access;
