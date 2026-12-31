-- The history of a text that does not fit its field (decision 0034 §4a, parça 8-1f). The text itself stands in
-- record.data under "$text", which needs nothing here. Its change is a row like any other, with '@text.' before
-- the path of the field:
--   '@text.field'       no item; or the place of a link with slots, counted from zero: '0', '1', ...
--   '@text.field.part'  the item of the group, an id of the definition
-- Never a link_id, and the values are a text or nothing.
--
-- Both constraints are only widened: what fitted before fits now, and a server from before this migration works
-- as it did. The rows that are there are therefore not read again under the lock (not valid, then validate).

alter table record_change
  drop constraint record_change_path,
  drop constraint record_change_place,
  add constraint record_change_path check (
    path collate "C" ~ '^(@text\.)?[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$'
    or path in ('@created', '@deleted', '@assigned_party')) not valid,
  add constraint record_change_place check (coalesce(
    case
      when path = '@created' then
        item is null and link_id is null and old_value is null and new_value = 'true'::jsonb
      when path = '@deleted' then
        item is null and link_id is null
        and (old_value, new_value) in (('false'::jsonb, 'true'::jsonb), ('true'::jsonb, 'false'::jsonb))
      when path = '@assigned_party' then
        item ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' and link_id is null
        and (old_value is null) <> (new_value is null)
      when path like '@text.%' then
        link_id is null
        and coalesce(jsonb_typeof(old_value), 'string') = 'string'
        and coalesce(jsonb_typeof(new_value), 'string') = 'string'
        and case
              when path like '@text.%.%' then item collate "C" ~ '^[a-z][a-z0-9_]*$'
              else item is null or item ~ '^(0|[1-9][0-9]{0,3})$'
            end
      when path like '%.%' then
        case
          when item is null then link_id is not null
          when link_id is null and item like '%-%' then
            item ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          else item collate "C" ~ '^[a-z][a-z0-9_]*$'
        end
      when item is not null then
        item ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' and link_id is null
      else true
    end, false)) not valid;

alter table record_change validate constraint record_change_path;
alter table record_change validate constraint record_change_place;

-- Whether a text was ever written into a place of a link: such a place is given to nobody else
-- (placesWritten). Only the rows of texts are in it, so no other write pays for it.
create index record_change_text on record_change (project_id, record_type, path, item)
  where path like '@text.%';
