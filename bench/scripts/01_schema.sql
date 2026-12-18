-- run as postgres superuser (owner) against db bench
create table record (
  id uuid primary key, account_id uuid not null, project_id uuid not null,
  type text not null, key text not null, party_id uuid, parent_id uuid,
  data jsonb not null default '{}', derived jsonb not null default '{}', state jsonb not null default '{}',
  version integer not null default 1, definition_version_id uuid not null,
  created_at timestamptz not null, created_by uuid not null, updated_at timestamptz not null, updated_by uuid not null,
  deleted_at timestamptz, deleted_by uuid);
create table record_link (id uuid primary key, account_id uuid not null, project_id uuid not null,
  from_id uuid not null references record, field text not null, to_id uuid not null references record,
  position int not null default 0, through jsonb);
create table record_change (id bigserial primary key, project_id uuid not null, operation_id uuid not null,
  record_id uuid not null, path text not null, old_value jsonb, new_value jsonb, changed_at timestamptz not null);

create role bench_app login;  -- non-owner, no superuser, no bypassrls
grant usage on schema public to bench_app;
grant select, insert, update, delete on record, record_link, record_change to bench_app;
grant usage, select on all sequences in schema public to bench_app;
alter table record enable row level security;
create policy record_isolation on record
  using (project_id = current_setting('app.project_id')::uuid and account_id = current_setting('app.account_id')::uuid);
