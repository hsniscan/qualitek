-- Platform group: accounts, users, memberships, projects, parties, project members, invitations.
--
-- Privileges are granted to the NOLOGIN group role qualitek_app_access, never to a login role:
-- the migration runner (scripts/db-migrate.ts) creates that group role and the application's
-- login role (APP_DB_USER) before any migration runs and makes the login role a member.
-- No migration contains a password or the name of the login role.

-- Functions the owner creates in this database from now on are not executable by PUBLIC (the
-- built-in default grants EXECUTE to PUBLIC). Applies to the role running the migrations, in this
-- database only, to functions and procedures created after this statement. Every function below
-- also revokes PUBLIC explicitly; the catalog test checks that the application can execute none.
alter default privileges revoke execute on functions from public;

-- Grants the application UPDATE on an explicit list of columns of one table: every column except
-- the identity and audit columns no table lets it change (id, account_id, project_id, created_at,
-- created_by) and the extra immutable_columns given. Never a table-wide UPDATE, so a column added
-- by a later migration is not updatable until that migration grants it by name. Do not call this
-- twice on a table: the second call would not know the first call's immutable_columns.
create function qualitek_grant_app_update(target regclass, immutable_columns text[] default '{}')
returns void
language plpgsql
set search_path = pg_catalog, public
as $fn$
declare
  unknown text[];
  updatable text;
begin
  select array_agg(c) into unknown
    from unnest(immutable_columns) as c
   where not exists (select 1 from pg_attribute a
                      where a.attrelid = target and a.attname = c
                        and a.attnum > 0 and not a.attisdropped);
  if unknown is not null then
    raise exception 'qualitek_grant_app_update(%): no such columns %', target, unknown;
  end if;
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into updatable
    from pg_attribute a
   where a.attrelid = target and a.attnum > 0 and not a.attisdropped
     and a.attname <> all (array['id', 'account_id', 'project_id', 'created_at', 'created_by']
                           || immutable_columns);
  if updatable is null then
    raise exception 'qualitek_grant_app_update(%): no updatable column left', target;
  end if;
  execute format('grant update (%s) on %s to qualitek_app_access', updatable, target);
end
$fn$;

revoke all on function qualitek_grant_app_update(regclass, text[]) from public;

-- Turns on project isolation for one table: row level security enabled and forced, one policy
-- with USING and WITH CHECK on the session's project and account, and the application's
-- privileges: SELECT and INSERT, UPDATE on the columns qualitek_grant_app_update allows (none
-- when append_only), never DELETE or TRUNCATE (rule 4). Used by every project-scoped table.
create function qualitek_project_isolation(
  target regclass,
  immutable_columns text[] default '{}',
  append_only boolean default false
) returns void
language plpgsql
set search_path = pg_catalog, public
as $fn$
begin
  if append_only and cardinality(immutable_columns) > 0 then
    raise exception 'qualitek_project_isolation(%): append_only takes no column list', target;
  end if;
  execute format('alter table %s enable row level security', target);
  execute format('alter table %s force row level security', target);
  execute format(
    'create policy project_isolation on %s
       using (project_id = nullif(current_setting(''app.project_id'', true), '''')::uuid
          and account_id = nullif(current_setting(''app.account_id'', true), '''')::uuid)
       with check (project_id = nullif(current_setting(''app.project_id'', true), '''')::uuid
          and account_id = nullif(current_setting(''app.account_id'', true), '''')::uuid)',
    target);
  execute format('grant select, insert on %s to qualitek_app_access', target);
  if not append_only then
    perform qualitek_grant_app_update(target, immutable_columns);
  end if;
end
$fn$;

revoke all on function qualitek_project_isolation(regclass, text[], boolean) from public;

-- The triggers report a broken rule with their own SQLSTATE in class QK, never 42501
-- (insufficient_privilege, which a caller reads as "no permission"): QK001 append-only table
-- (0006), QK002 frozen row, QK003 write-once column. See db/migrations/README.md.

-- Trigger function: refuses every UPDATE of a row once the column named by the trigger's argument
-- is set (a decided row is frozen). For the owner too; the triggers are ENABLE ALWAYS.
create function qualitek_frozen_once_set() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $fn$
begin
  if to_jsonb(old) ->> tg_argv[0] is not null then
    raise exception '% %: % is set, the decided row cannot change', tg_table_name,
      to_jsonb(old) ->> 'id', tg_argv[0]
      using errcode = 'QK002';
  end if;
  return new;
end
$fn$;

revoke all on function qualitek_frozen_once_set() from public;

-- Trigger function: each column named by the trigger's arguments may be set once (from null) and
-- never changed afterwards.
create function qualitek_write_once() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $fn$
declare
  col text;
begin
  foreach col in array tg_argv loop
    if to_jsonb(old) ->> col is not null
       and (to_jsonb(new) -> col) is distinct from (to_jsonb(old) -> col) then
      raise exception '% %: % cannot change once it is set', tg_table_name,
        to_jsonb(old) ->> 'id', col
        using errcode = 'QK003';
    end if;
  end loop;
  return new;
end
$fn$;

revoke all on function qualitek_write_once() from public;

-- Exempt from project isolation (no project_id): account, app_user, account_member, project,
-- package. See docs/kararlar/0008-veri-tabani-ve-yalitim-secimleri.md.

create table account (
  id            uuid primary key default uuidv7(),
  name          text not null,
  billing_email text,
  country       text,
  status        text not null default 'active'
                check (status in ('active', 'suspended', 'closed')),
  created_at    timestamptz not null default now(),
  -- Nullable: an account is created at sign-up, possibly before its first user row.
  created_by    uuid
);

create table app_user (
  id            uuid primary key default uuidv7(),
  email         text not null,
  display_name  text not null,
  locale        text not null default 'tr' check (locale in ('tr', 'en')),
  password_hash text,
  mfa_secret    text,
  last_login_at timestamptz,
  created_at    timestamptz not null default now(),
  -- Nullable: a user signing up creates their own row; there is no earlier user.
  created_by    uuid references app_user (id)
);

create unique index app_user_email_key on app_user (lower(email));

alter table account add foreign key (created_by) references app_user (id);

-- No row level security and no privilege at all for the application in İş 2: nothing reads
-- these tables yet, and app_user holds password_hash and mfa_secret. İş 3 adds access through
-- narrow means (row level security or SECURITY DEFINER functions) and keeps mfa_secret out of the
-- application's direct reach (decision 0008, open item). Foreign keys from other tables still
-- work: PostgreSQL checks them as the owner of the referenced table.

create table account_member (
  id           uuid primary key default uuidv7(),
  account_id   uuid not null references account (id),
  user_id      uuid not null references app_user (id),
  account_role text not null check (account_role in ('owner', 'project_manager', 'member')),
  created_at   timestamptz not null default now(),
  created_by   uuid not null references app_user (id),
  unique (account_id, user_id)
);

create table project (
  id                    uuid primary key default uuidv7(),
  account_id            uuid not null references account (id),
  name                  text not null,
  code                  text,
  timezone              text not null default 'UTC',
  -- Foreign key to definition_version is added in 0002 (the table does not exist yet).
  current_definition_id uuid,
  status                text not null default 'active' check (status in ('active', 'archived')),
  trash_days            integer not null default 30 check (trash_days > 0),
  created_at            timestamptz not null default now(),
  created_by            uuid not null references app_user (id),
  -- Target of the composite foreign keys that keep a child row inside its project's account.
  unique (id, account_id)
);

-- Account-level isolation for the two account-scoped platform tables.
alter table account_member enable row level security;
alter table account_member force row level security;
create policy account_isolation on account_member
  using (account_id = nullif(current_setting('app.account_id', true), '')::uuid)
  with check (account_id = nullif(current_setting('app.account_id', true), '')::uuid);

alter table project enable row level security;
alter table project force row level security;
create policy account_isolation on project
  using (account_id = nullif(current_setting('app.account_id', true), '')::uuid)
  with check (account_id = nullif(current_setting('app.account_id', true), '')::uuid);

grant select, insert on account_member, project to qualitek_app_access;
-- A membership is not handed to another user: a new membership is a new row.
select qualitek_grant_app_update('account_member', array['user_id']);
select qualitek_grant_app_update('project');

create table party (
  id         uuid primary key default uuidv7(),
  account_id uuid not null,
  project_id uuid not null,
  key        text not null,
  name       text not null,
  kind       text not null
             check (kind in ('main_contractor', 'subcontractor', 'client', 'third_party')),
  created_at timestamptz not null default now(),
  created_by uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  unique (project_id, key),
  unique (id, project_id)
);
select qualitek_project_isolation('party');

create table project_member (
  id         uuid primary key default uuidv7(),
  account_id uuid not null,
  project_id uuid not null,
  user_id    uuid not null references app_user (id),
  role_keys  text[] not null default '{}',
  party_id   uuid,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (party_id, project_id) references party (id, project_id),
  unique (project_id, user_id)
);
select qualitek_project_isolation('project_member', array['user_id']);

create table invitation (
  id          uuid primary key default uuidv7(),
  account_id  uuid not null,
  project_id  uuid not null,
  email       text not null,
  role_keys   text[] not null default '{}',
  party_id    uuid,
  expires_at  timestamptz not null,
  accepted_at timestamptz,
  created_at  timestamptz not null default now(),
  created_by  uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (party_id, project_id) references party (id, project_id)
);
-- An invitation goes to the address it was written for; another address is a new invitation.
select qualitek_project_isolation('invitation', array['email']);
