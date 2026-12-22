-- Invitations, parties and membership operations: the tables (decision 0013 §2, §4, §9, §11;
-- İş 3d-2a). The helpers and the first functions that use them are in 0014.
--
-- No path of the application has written an invitation or a party before this file. On a database
-- that holds an invitation all the same the file stops at the first new NOT NULL column and changes
-- nothing: such a row has no key anybody could accept it with.

-- 1. Invitations.

-- token_hash is sha256(h1), and h1 is sha256 of the key in the link: whoever can read this column
-- cannot accept the invitation (decision 0013 §5). email is empty only once it was hidden: the
-- address of somebody who never joined can be taken away while the row stays (§2). Who accepted or
-- withdrew it and when come in pairs, and only one of the two can happen.
alter table invitation
  alter column email drop not null,
  alter column role_keys drop default,
  alter column party_id set not null,
  add column token_hash bytea not null,
  add column accepted_by uuid references app_user (id),
  add column revoked_at timestamptz,
  add column revoked_by uuid references app_user (id),
  add column email_hidden_at timestamptz,
  add constraint invitation_token_hash_key unique (token_hash),
  add constraint invitation_token_hash_check check (octet_length(token_hash) = 32),
  add constraint invitation_accepted_pair check ((accepted_at is null) = (accepted_by is null)),
  add constraint invitation_revoked_pair check ((revoked_at is null) = (revoked_by is null)),
  add constraint invitation_closed_once check (accepted_at is null or revoked_at is null),
  add constraint invitation_email_hidden check ((email is null) = (email_hidden_at is not null)),
  add constraint invitation_accepted_email_stays
    check (email_hidden_at is null or accepted_at is null),
  -- The rule of registration: a looser one would open invitations nobody can ever accept.
  add constraint invitation_email_check
    check (email is null or (public.auth_email_ok(email) and email = pg_catalog.btrim(email))),
  add constraint invitation_role_keys_check check (cardinality(role_keys) between 1 and 10);

-- One invitation per address and project that is neither accepted nor withdrawn, expired ones
-- included: a new one withdraws the old one first. Hidden addresses are null and never clash.
create unique index invitation_unclosed_email_key on invitation (project_id, lower(email))
  where accepted_at is null and revoked_at is null;
-- "What did this person send" when they leave (app_invitations_withdraw).
create index invitation_unclosed_created_by_idx on invitation (created_by)
  where accepted_at is null and revoked_at is null;

-- A closed invitation (accepted, withdrawn, or with a hidden address) never changes again (QK002).
-- The one exception is hiding the address of an invitation nobody accepted, once it was withdrawn
-- or has expired: email becomes empty, email_hidden_at is filled and nothing else changes. That is
-- also the only way an address changes in any row: another address is another invitation. For the
-- owner too; ENABLE ALWAYS.
create function invitation_frozen() returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v_hidden public.invitation%rowtype := old;
begin
  if old.accepted_at is null and old.revoked_at is null and old.email_hidden_at is null
     and new.email is not distinct from old.email
     and new.email_hidden_at is null then
    return new;
  end if;

  v_hidden.email := null;
  v_hidden.email_hidden_at := new.email_hidden_at;
  if new.email_hidden_at is not null
     and old.email_hidden_at is null
     and old.accepted_at is null
     and (old.revoked_at is not null or old.expires_at <= pg_catalog.now())
     and new is not distinct from v_hidden then
    return new;
  end if;

  raise exception 'invitation %: a closed invitation cannot change; only the address of one that was withdrawn or has expired can be hidden, alone and once', old.id
    using errcode = 'QK002';
end
$fn$;

revoke all on function invitation_frozen() from public;

create trigger invitation_frozen
  before update on invitation
  for each row execute function invitation_frozen();
alter table invitation enable always trigger invitation_frozen;

-- 2. Parties: the table is the only source (decision 0013 §4). Names follow the label rule, like
-- accounts and projects, and are unique in the project as they are written.
alter table party
  add constraint party_name_check
    check (public.qualitek_label_ok(name, 120) and name = pg_catalog.btrim(name, ' ')),
  add constraint party_project_name_key unique (project_id, name);

-- 3. Membership operations (decision 0013 §11): what happened to a party, an invitation or a
-- member. detail holds { action, before, after }: a party's name, but no person's name and no
-- address. Written with the row
-- and never changed: no UPDATE privilege is granted on it.
alter table operation drop constraint operation_kind_check;
alter table operation add constraint operation_kind_check
  check (kind in ('edit', 'bulk_edit', 'import', 'rule_apply', 'definition_change', 'revert',
                  'membership'));
alter table operation add column detail jsonb;

-- 4. Parties, invitations and memberships are written only by functions from here on: they decide
-- who sees a project and as whom. Revoking UPDATE on a table also revokes its column grants. The
-- application keeps SELECT on the three, inside the project scope.
revoke insert, update on invitation from qualitek_app_access;
revoke insert, update on party from qualitek_app_access;
revoke update (party_id) on project_member from qualitek_app_access;
