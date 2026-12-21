begin;

-- Supabase enforces explicit filters on updates through the Data API.
create or replace function public.gallery_sync_report(reader_token text, run_id bigint, outcome text, repository jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from gallery_private.curation
    where export_token_hash = sha256(convert_to(reader_token, 'UTF8'))) then
    raise insufficient_privilege;
  end if;
  if run_id is null or run_id <= 0 or outcome is null or outcome not in ('success','failure','cancelled')
    or (outcome = 'success' and (jsonb_typeof(repository->'hidden') is distinct from 'array'
      or jsonb_typeof(repository->'cards') is distinct from 'object')) then
    raise invalid_parameter_value;
  end if;
  update gallery_private.github_sync set
    synced_at = case when outcome = 'success' then now() else synced_at end,
    snapshot = case when outcome = 'success' then repository else snapshot end,
    failed = outcome <> 'success',
    requested_run = case when requested_run = run_id or requested_at < now() - interval '7 minutes'
      then null else requested_run end
  where singleton;
end
$$;

create or replace function public.gallery_publish(expected uuid, edits jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  settings gallery_private.curation;
  edit jsonb;
  k text;
  patch jsonb;
  seen text[] := '{}';
  visible boolean;
begin
  if not gallery_private.can_edit() then raise insufficient_privilege; end if;
  select * into strict settings from gallery_private.curation where editor = auth.uid() for update;
  if expected is distinct from settings.revision then
    return public.gallery_editor() || '{"conflict":true}'::jsonb;
  end if;
  if jsonb_typeof(edits) is distinct from 'array' or jsonb_array_length(edits) not between 1 and 1000
     or octet_length(edits::text) > 2097152 then raise invalid_parameter_value; end if;
  for edit in select value from jsonb_array_elements(edits) loop
    k := edit->>'key';
    if k is null or not settings.catalog ? k or k = any(seen)
      or not edit ?| array['hidden','card'] or edit - array['key','hidden','card'] <> '{}'
    then raise invalid_parameter_value; end if;
    seen := array_append(seen, k);
    patch := coalesce(settings.changes->k, '{}');
    if edit ? 'card' then
      perform gallery_private.validate_card(edit->'card', settings.categories, settings.tags);
      patch := patch || jsonb_build_object('card', edit->'card');
    end if;
    if edit ? 'hidden' then
      if jsonb_typeof(edit->'hidden') <> 'boolean' or (k = settings.protected_key and edit->'hidden' = 'true')
      then raise invalid_parameter_value; end if;
      visible := edit->'hidden' = 'false';
      patch := patch || jsonb_build_object('hidden', not visible);
      insert into gallery_private.effects(effect,listed) values(k,visible)
        on conflict(effect) do update set listed = excluded.listed;
    end if;
    settings.changes := jsonb_set(settings.changes, array[k], patch);
  end loop;
  update gallery_private.curation set changes = settings.changes, revision = gen_random_uuid()
  where singleton and editor = auth.uid();
  return public.gallery_editor();
end
$$;

commit;
