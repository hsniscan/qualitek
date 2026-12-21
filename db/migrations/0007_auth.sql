-- Registration, login and sessions (decision 0010, İş 3a).
--
-- The application role gets no privilege on app_user, account, app_session or auth_throttle.
-- It reaches them only through the six SECURITY DEFINER functions at the end of this file.
-- Every such function: search_path = '' and every object schema-qualified, types included (with
-- an empty search_path the session's temporary schema is still searched first for relations and
-- type names, so an unqualified `bytea` or `app_user` could be a temporary object of the caller);
-- no dynamic SQL; PUBLIC cannot run it, only qualitek_app_access; it validates its own arguments;
-- lifetimes and limits are constants written here, never parameters.
--
-- The helpers below are not SECURITY DEFINER but follow the same rules: called from a definer
-- function they run with the owner's rights.
--
-- The caller passes one counter key, the address key: an opaque 32-byte value (an HMAC of the
-- client address computed by the server). The keys tied to the e-mail address are derived here
-- from the normalised address, lower(btrim(coalesce(p_email, ''))), so a caller cannot choose
-- them: the pair key from that address and the address key, the email key from the address only.
-- Every key is stored hashed once more with a purpose prefix (register, login_pair, login_email,
-- login_ip), so no two limits ever share a counter.
--
-- Invalid arguments raise SQLSTATE QK010 (db/migrations/README.md); the message names the
-- argument, never its value.

create table app_session (
  id           uuid primary key default uuidv7(),
  user_id      uuid not null references app_user (id),
  -- SHA-256 of the random session token; the token itself is only in the browser's cookie.
  token_hash   bytea not null unique check (octet_length(token_hash) = 32),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  last_seen_at timestamptz not null default now(),
  -- A logout or a new login writes this; the row is never deleted (rule 4).
  revoked_at   timestamptz
);

create table auth_throttle (
  key_hash          bytea primary key check (octet_length(key_hash) = 32),
  window_started_at timestamptz not null,
  attempts          integer not null
);

-- No grant on either table: the application reaches them only through the functions below.

-- True when the trimmed address is printable ASCII without spaces, at most 254 characters, with
-- exactly one @, 1 to 64 characters before it and a non-empty domain (no dot required).
create function auth_email_ok(p_email pg_catalog.text) returns pg_catalog.bool
language sql immutable
set search_path = ''
as $fn$
  select coalesce(pg_catalog.btrim(p_email) operator(pg_catalog.~) '^[!-~]{1,254}$'
                  and pg_catalog.btrim(p_email) operator(pg_catalog.~) '^[^@]{1,64}@[^@]+$',
                  false)
$fn$;

revoke all on function auth_email_ok(pg_catalog.text) from public;

-- True when the value is a PHC string this platform accepts: argon2id, version 19, memory
-- 8192..262144 KiB, 1..10 passes, 1..8 lanes, unpadded base64 salt of 16..64 bytes and an
-- unpadded base64 hash of exactly 32 bytes.
create function auth_phc_ok(p_phc pg_catalog.text) returns pg_catalog.bool
language sql immutable
set search_path = ''
as $fn$
  select coalesce(
    (select m[1]::pg_catalog.int4 between 8192 and 262144
        and m[2]::pg_catalog.int4 between 1 and 10
        and m[3]::pg_catalog.int4 between 1 and 8
       from pg_catalog.regexp_match(
              p_phc,
              '^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$[A-Za-z0-9+/]{22,86}\$[A-Za-z0-9+/]{43}$'
            ) as m),
    false)
$fn$;

revoke all on function auth_phc_ok(pg_catalog.text) from public;

-- The stored counter key for one purpose and one caller key.
create function auth_throttle_key(p_purpose pg_catalog.text, p_key pg_catalog.bytea)
returns pg_catalog.bytea
language sql immutable
set search_path = ''
as $fn$
  select pg_catalog.sha256(pg_catalog.convert_to(p_purpose || ':', 'UTF8') || p_key)
$fn$;

revoke all on function auth_throttle_key(pg_catalog.text, pg_catalog.bytea) from public;

-- SHA-256 of the normalised address (trimmed of spaces, lower case; a missing address counts as
-- the empty one), followed by p_extra. The source of the pair and email keys.
create function auth_email_digest(p_email pg_catalog.text, p_extra pg_catalog.bytea)
returns pg_catalog.bytea
language sql immutable
set search_path = ''
as $fn$
  select pg_catalog.sha256(
    pg_catalog.convert_to(pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, ''))), 'UTF8')
    || p_extra)
$fn$;

revoke all on function auth_email_digest(pg_catalog.text, pg_catalog.bytea) from public;

-- Counts one attempt against a stored key and returns the new count. A window older than
-- p_window starts over at 1. The upsert takes the row lock, so concurrent callers are counted one
-- after another and each sees its own count.
create function auth_throttle_bump(p_key_hash pg_catalog.bytea, p_window pg_catalog.interval)
returns pg_catalog.int4
language sql volatile
set search_path = ''
as $fn$
  insert into public.auth_throttle as t (key_hash, window_started_at, attempts)
  values (p_key_hash, pg_catalog.now(), 1)
  on conflict (key_hash) do update
     set window_started_at = case when t.window_started_at <= pg_catalog.now() - p_window
                                  then pg_catalog.now() else t.window_started_at end,
         attempts = case when t.window_started_at <= pg_catalog.now() - p_window
                         then 1 else t.attempts + 1 end
  returning attempts
$fn$;

revoke all on function auth_throttle_bump(pg_catalog.bytea, pg_catalog.interval) from public;

-- Seconds until the key's window ends when it holds at least p_limit attempts in its current
-- window (at least 1), else 0. Reads only.
create function auth_throttle_retry(
  p_key_hash pg_catalog.bytea,
  p_window pg_catalog.interval,
  p_limit pg_catalog.int4
) returns pg_catalog.int4
language sql stable
set search_path = ''
as $fn$
  select coalesce(
    (select greatest(1, pg_catalog.ceil(extract(epoch from
              t.window_started_at + p_window - pg_catalog.now()))::pg_catalog.int4)
       from public.auth_throttle as t
      where t.key_hash = p_key_hash
        and t.attempts >= p_limit
        and t.window_started_at > pg_catalog.now() - p_window),
    0)
$fn$;

revoke all on function auth_throttle_retry(pg_catalog.bytea, pg_catalog.interval, pg_catalog.int4)
  from public;

-- Raises QK010 unless the value is exactly 32 bytes.
create function auth_require_32(p_value pg_catalog.bytea, p_name pg_catalog.text)
returns void
language plpgsql immutable
set search_path = ''
as $fn$
begin
  if p_value is null or pg_catalog.octet_length(p_value) <> 32 then
    raise exception 'auth: invalid argument %', p_name using errcode = 'QK010';
  end if;
end
$fn$;

revoke all on function auth_require_32(pg_catalog.bytea, pg_catalog.text) from public;

-- Registration pre-check; writes nothing. The seconds the caller must wait when the address key's
-- register counter is full (10 registrations in its current hour), else 0: exactly when
-- auth_register would answer 'throttled' (its count after the bump would pass 10). The server asks
-- before hashing a password, so a locked client costs no hash. auth_register still enforces the
-- limit itself; this answer is only an early refusal.
create function auth_register_start(p_ip_key pg_catalog.bytea)
returns table (retry_after_seconds pg_catalog.int4)
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  perform public.auth_require_32(p_ip_key, 'p_ip_key');
  return query
  select public.auth_throttle_retry(public.auth_throttle_key('register', p_ip_key),
                                    '1 hour'::pg_catalog.interval, 10);
end
$fn$;

revoke all on function auth_register_start(pg_catalog.bytea) from public;
grant execute on function auth_register_start(pg_catalog.bytea) to qualitek_app_access;

-- Registration. Validates everything, counts the call against the address key (10 an hour),
-- inserts the user unless the address is taken, then closes the presented session (when given
-- and still open) and opens the first session (30 days). The display name, trimmed of ASCII
-- spaces only, is 1 to 100 characters without C0 or C1 controls, DEL, U+00AD, U+034F, U+061C,
-- U+180E, U+200B, U+200E, U+200F, U+2028-U+202E, U+2060-U+206F, U+FEFF, U+FFF9-U+FFFB or tag
-- characters (U+E0000-U+E007F); the joiners U+200C and U+200D are allowed. It holds at least one
-- letter or digit: [[:alnum:]] under the builtin pg_unicode_fast collation (Unicode Alphabetic or
-- decimal digit, the same on every server whatever its locale), not counting the four Hangul
-- fillers U+115F, U+1160, U+3164, U+FFA0. The rule is in db/migrations/README.md.
create function auth_register(
  p_email pg_catalog.text,
  p_display_name pg_catalog.text,
  p_locale pg_catalog.text,
  p_password_phc pg_catalog.text,
  p_token_hash pg_catalog.bytea,
  p_ip_key pg_catalog.bytea,
  p_presented_token_hash pg_catalog.bytea default null
) returns table (outcome pg_catalog.text, user_id pg_catalog.uuid,
                 retry_after_seconds pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text := pg_catalog.btrim(p_display_name);
  v_key pg_catalog.bytea;
  v_user pg_catalog.uuid;
begin
  if not public.auth_email_ok(p_email) then
    raise exception 'auth: invalid argument p_email' using errcode = 'QK010';
  end if;
  if v_name is null or pg_catalog.char_length(v_name) not between 1 and 100
     or v_name operator(pg_catalog.~)
        ('[\u0001-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B\u200E\u200F\u2028-\u202E'
         '\u2060-\u206F\uFEFF\uFFF9-\uFFFB\U000E0000-\U000E007F]')
     or not ((v_name collate pg_catalog.pg_unicode_fast) operator(pg_catalog.~)
             '(?![\u115F\u1160\u3164\uFFA0])[[:alnum:]]') then
    raise exception 'auth: invalid argument p_display_name' using errcode = 'QK010';
  end if;
  if p_locale is null or p_locale not in ('tr', 'en') then
    raise exception 'auth: invalid argument p_locale' using errcode = 'QK010';
  end if;
  if not public.auth_phc_ok(p_password_phc) then
    raise exception 'auth: invalid argument p_password_phc' using errcode = 'QK010';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  perform public.auth_require_32(p_ip_key, 'p_ip_key');
  if p_presented_token_hash is not null then
    perform public.auth_require_32(p_presented_token_hash, 'p_presented_token_hash');
  end if;

  v_key := public.auth_throttle_key('register', p_ip_key);
  if public.auth_throttle_bump(v_key, '1 hour'::pg_catalog.interval) > 10 then
    return query select 'throttled'::pg_catalog.text, null::pg_catalog.uuid,
      public.auth_throttle_retry(v_key, '1 hour'::pg_catalog.interval, 11);
    return;
  end if;

  insert into public.app_user as u (email, display_name, locale, password_hash, last_login_at)
  values (pg_catalog.btrim(p_email), v_name, p_locale, p_password_phc, pg_catalog.now())
  on conflict ((pg_catalog.lower(email))) do nothing
  returning u.id into v_user;

  if v_user is null then
    return query select 'email_taken'::pg_catalog.text, null::pg_catalog.uuid, 0;
    return;
  end if;

  if p_presented_token_hash is not null then
    update public.app_session as s
       set revoked_at = pg_catalog.now()
     where s.token_hash = p_presented_token_hash and s.revoked_at is null;
  end if;

  insert into public.app_session (user_id, token_hash, expires_at)
  values (v_user, p_token_hash, pg_catalog.now() + '30 days'::pg_catalog.interval);

  return query select 'created'::pg_catalog.text, v_user, 0;
end
$fn$;

revoke all on function auth_register(pg_catalog.text, pg_catalog.text, pg_catalog.text,
  pg_catalog.text, pg_catalog.bytea, pg_catalog.bytea, pg_catalog.bytea) from public;
grant execute on function auth_register(pg_catalog.text, pg_catalog.text, pg_catalog.text,
  pg_catalog.text, pg_catalog.bytea, pg_catalog.bytea, pg_catalog.bytea) to qualitek_app_access;

-- First login step; writes nothing. Returns the stored PHC string up to and including its last
-- '$' (algorithm, version, parameters, salt; never the hash) or null when the address is unknown,
-- invalid or has no valid password, and the seconds the caller must wait when any of the three
-- counters is locked (pair: 5 attempts in 15 minutes; email: 100 attempts in an hour; address
-- key: 100 failures in 15 minutes), else 0.
create function auth_login_start(
  p_email pg_catalog.text,
  p_ip_key pg_catalog.bytea
) returns table (phc_prefix pg_catalog.text, retry_after_seconds pg_catalog.int4)
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  perform public.auth_require_32(p_ip_key, 'p_ip_key');
  return query
  select (select pg_catalog.regexp_replace(u.password_hash, '[^$]*$', '')
            from public.app_user as u
           where public.auth_email_ok(p_email)
             and pg_catalog.lower(u.email) = pg_catalog.lower(pg_catalog.btrim(p_email))
             and public.auth_phc_ok(u.password_hash)),
         greatest(
           public.auth_throttle_retry(
             public.auth_throttle_key('login_pair', public.auth_email_digest(p_email, p_ip_key)),
             '15 minutes'::pg_catalog.interval, 5),
           public.auth_throttle_retry(
             public.auth_throttle_key('login_email',
                                      public.auth_email_digest(p_email, ''::pg_catalog.bytea)),
             '1 hour'::pg_catalog.interval, 100),
           public.auth_throttle_retry(public.auth_throttle_key('login_ip', p_ip_key),
                                      '15 minutes'::pg_catalog.interval, 100));
end
$fn$;

revoke all on function auth_login_start(pg_catalog.text, pg_catalog.bytea) from public;
grant execute on function auth_login_start(pg_catalog.text, pg_catalog.bytea)
  to qualitek_app_access;

-- Second login step. Unknown and invalid addresses take exactly the same path. Before any
-- comparison:
--   1. counts the attempt against the pair key (address and address key); past 5 in 15 minutes
--      it stops here;
--   2. stops when the address key is locked (100 failures in 15 minutes; read only);
--   3. counts the attempt against the email key (address only); past 100 in an hour it stops.
-- Rows are locked in this order: pair, then email, then (after a failed comparison) the address
-- key; every call takes them in the same order and holds them to the end of its transaction, so
-- concurrent calls cannot deadlock. A call the pair stops never counts against the email, so one
-- address key reaches the email counter at most 20 times an hour and cannot lock it.
-- Then compares the given hash segment with the stored one, exactly (text equality after a strict
-- 43-character base64 pattern). On a match: resets the pair and email counters, revokes the
-- presented session, opens a new one (30 days), records the login and replaces the stored hash
-- with p_rehash_phc when that is a valid PHC string. Otherwise (wrong hash, unknown or invalid
-- address, no password) counts a failure against the address key.
create function auth_login_finish(
  p_email pg_catalog.text,
  p_hash_segment pg_catalog.text,
  p_ip_key pg_catalog.bytea,
  p_token_hash pg_catalog.bytea,
  p_presented_token_hash pg_catalog.bytea default null,
  p_rehash_phc pg_catalog.text default null
) returns table (outcome pg_catalog.text, user_id pg_catalog.uuid,
                 retry_after_seconds pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_pair pg_catalog.bytea;
  v_email_key pg_catalog.bytea;
  v_ip pg_catalog.bytea;
  v_retry pg_catalog.int4;
  v_user pg_catalog.uuid;
  v_hash pg_catalog.text;
begin
  perform public.auth_require_32(p_ip_key, 'p_ip_key');
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_presented_token_hash is not null then
    perform public.auth_require_32(p_presented_token_hash, 'p_presented_token_hash');
  end if;

  v_pair := public.auth_throttle_key('login_pair', public.auth_email_digest(p_email, p_ip_key));
  v_email_key := public.auth_throttle_key('login_email',
                                          public.auth_email_digest(p_email, ''::pg_catalog.bytea));
  v_ip := public.auth_throttle_key('login_ip', p_ip_key);

  if public.auth_throttle_bump(v_pair, '15 minutes'::pg_catalog.interval) > 5 then
    return query select 'throttled'::pg_catalog.text, null::pg_catalog.uuid,
      public.auth_throttle_retry(v_pair, '15 minutes'::pg_catalog.interval, 5);
    return;
  end if;

  v_retry := public.auth_throttle_retry(v_ip, '15 minutes'::pg_catalog.interval, 100);
  if v_retry > 0 then
    return query select 'throttled'::pg_catalog.text, null::pg_catalog.uuid, v_retry;
    return;
  end if;

  if public.auth_throttle_bump(v_email_key, '1 hour'::pg_catalog.interval) > 100 then
    return query select 'throttled'::pg_catalog.text, null::pg_catalog.uuid,
      public.auth_throttle_retry(v_email_key, '1 hour'::pg_catalog.interval, 100);
    return;
  end if;

  if public.auth_email_ok(p_email) then
    select u.id, u.password_hash into v_user, v_hash
      from public.app_user as u
     where pg_catalog.lower(u.email) = pg_catalog.lower(pg_catalog.btrim(p_email));
  end if;

  if v_user is null
     or not public.auth_phc_ok(v_hash)
     or p_hash_segment is null
     or p_hash_segment operator(pg_catalog.!~) '^[A-Za-z0-9+/]{43}$'
     or pg_catalog.substring(v_hash, '[^$]*$') operator(pg_catalog.<>) p_hash_segment then
    perform public.auth_throttle_bump(v_ip, '15 minutes'::pg_catalog.interval);
    return query select 'invalid'::pg_catalog.text, null::pg_catalog.uuid, 0;
    return;
  end if;

  update public.auth_throttle as t
     set attempts = 0, window_started_at = pg_catalog.now()
   where t.key_hash = v_pair or t.key_hash = v_email_key;

  if p_presented_token_hash is not null then
    update public.app_session as s
       set revoked_at = pg_catalog.now()
     where s.token_hash = p_presented_token_hash and s.revoked_at is null;
  end if;

  insert into public.app_session (user_id, token_hash, expires_at)
  values (v_user, p_token_hash, pg_catalog.now() + '30 days'::pg_catalog.interval);

  update public.app_user as u
     set last_login_at = pg_catalog.now(),
         password_hash = case when public.auth_phc_ok(p_rehash_phc) then p_rehash_phc
                              else u.password_hash end
   where u.id = v_user;

  return query select 'ok'::pg_catalog.text, v_user, 0;
end
$fn$;

revoke all on function auth_login_finish(pg_catalog.text, pg_catalog.text, pg_catalog.bytea,
  pg_catalog.bytea, pg_catalog.bytea, pg_catalog.text) from public;
grant execute on function auth_login_finish(pg_catalog.text, pg_catalog.text, pg_catalog.bytea,
  pg_catalog.bytea, pg_catalog.bytea, pg_catalog.text) to qualitek_app_access;

-- The user of a valid session: not revoked, not past expires_at, used within the last 7 days.
-- Moves last_seen_at to now when it is older than 1 hour. No row for any other token.
create function auth_session_user(p_token_hash pg_catalog.bytea)
returns table (user_id pg_catalog.uuid, email pg_catalog.text, display_name pg_catalog.text,
               locale pg_catalog.text, expires_at pg_catalog.timestamptz)
language plpgsql volatile security definer
set search_path = ''
as $fn$
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');

  update public.app_session as s
     set last_seen_at = pg_catalog.now()
   where s.token_hash = p_token_hash
     and s.revoked_at is null
     and pg_catalog.now() < s.expires_at
     and pg_catalog.now() - s.last_seen_at <= '7 days'::pg_catalog.interval
     and s.last_seen_at < pg_catalog.now() - '1 hour'::pg_catalog.interval;

  return query
  select u.id, u.email, u.display_name, u.locale, s.expires_at
    from public.app_session as s
    join public.app_user as u on u.id = s.user_id
   where s.token_hash = p_token_hash
     and s.revoked_at is null
     and pg_catalog.now() < s.expires_at
     and pg_catalog.now() - s.last_seen_at <= '7 days'::pg_catalog.interval;
end
$fn$;

revoke all on function auth_session_user(pg_catalog.bytea) from public;
grant execute on function auth_session_user(pg_catalog.bytea) to qualitek_app_access;

-- Logout: closes the session if it is still open. Calling it again changes nothing.
create function auth_session_revoke(p_token_hash pg_catalog.bytea)
returns void
language plpgsql volatile security definer
set search_path = ''
as $fn$
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  update public.app_session as s
     set revoked_at = pg_catalog.now()
   where s.token_hash = p_token_hash and s.revoked_at is null;
end
$fn$;

revoke all on function auth_session_revoke(pg_catalog.bytea) from public;
grant execute on function auth_session_revoke(pg_catalog.bytea) to qualitek_app_access;
