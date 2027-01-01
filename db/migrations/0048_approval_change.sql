-- The history of an approval (decision 0034 §4c, parça 8-11c): somebody has said of a doubtful value that it is right.
-- The approval itself stands in record.data under "$ok", which needs nothing here. Its change is a row like any other:
--   '@ok.rule'               the id of the rule
--   '@ok.$ahead.field'       a day that is still to come; of a field of a group '@ok.$ahead.item.part'
-- Never an item or a link_id: who is told of a change is asked with its type and its path alone. The values are the
-- copy of what was approved, an object, or nothing.
--
-- Both constraints are only widened: what fitted before fits now, and a server from before this migration works as it
-- did. The rows that are there are read by the next migration, in a transaction of its own: here the table is locked.

alter table record_change
  drop constraint record_change_path,
  drop constraint record_change_place,
  add constraint record_change_path check (
    path collate "C" ~ '^(@text\.)?[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$'
    or path collate "C" ~ '^@ok\.([a-z][a-z0-9_]*|\$ahead\.[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?)$'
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
      when path like '@ok.%' then
        item is null and link_id is null
        and coalesce(jsonb_typeof(old_value), 'object') = 'object'
        and coalesce(jsonb_typeof(new_value), 'object') = 'object'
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
