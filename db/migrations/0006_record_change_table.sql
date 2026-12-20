-- History group, part 2: field-level change rows. Append-only for everyone (rule 4).

create table record_change (
  id           uuid primary key default uuidv7(),
  account_id   uuid not null,
  project_id   uuid not null,
  operation_id uuid not null,
  record_id    uuid not null,
  path         text not null,
  old_value    jsonb,
  new_value    jsonb,
  changed_at   timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  created_by   uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (operation_id, project_id) references operation (id, project_id),
  foreign key (record_id, project_id) references record (id, project_id)
);
select qualitek_project_isolation('record_change', append_only => true);

create index record_change_record_changed on record_change (record_id, changed_at);

create function record_change_append_only() returns trigger
language plpgsql
as $fn$
begin
  raise exception 'record_change is append-only: % is not allowed', tg_op
    using errcode = 'QK001';
end
$fn$;

revoke all on function record_change_append_only() from public;

create trigger record_change_no_update_delete
  before update or delete on record_change
  for each row execute function record_change_append_only();

create trigger record_change_no_truncate
  before truncate on record_change
  for each statement execute function record_change_append_only();

-- ALWAYS: the triggers fire even with session_replication_role = replica.
alter table record_change enable always trigger record_change_no_update_delete;
alter table record_change enable always trigger record_change_no_truncate;
