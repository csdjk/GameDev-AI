begin;

-- The owner is provisioned by the project operator, independently of statistics access.
create table gallery_private.curation (
  singleton boolean primary key default true check (singleton),
  editor uuid references auth.users(id) on delete set null,
  revision uuid not null default gen_random_uuid(),
  catalog jsonb not null default '{}',
  changes jsonb not null default '{}',
  categories jsonb not null default '[]',
  tags jsonb not null default '[]',
  protected_key text
);
alter table gallery_private.curation enable row level security;
revoke all on gallery_private.curation from public, anon, authenticated;
insert into gallery_private.curation default values;

create function gallery_private.can_edit()
returns boolean language sql stable set search_path = '' as $$
  select (auth.jwt()->'app_metadata'->>'provider') is not distinct from 'github'
    and exists (select from gallery_private.curation where editor = auth.uid())
$$;

create or replace function public.gallery_mine(account uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from account then
    raise insufficient_privilege;
  end if;
  return (select jsonb_build_object(
    'likes', coalesce(jsonb_agg(effect) filter (where kind = 'like'), '[]'::jsonb),
    'favorites', coalesce(jsonb_agg(effect) filter (where kind = 'favorite'), '[]'::jsonb))
    from gallery_private.marks join gallery_private.effects using (effect)
    where owner_id = account and listed)
    || case when gallery_private.can_read_stats() then '{"stats":true}'::jsonb else '{}'::jsonb end
    || case when gallery_private.can_edit() then '{"manage":true}'::jsonb else '{}'::jsonb end;
end
$$;

-- Return only published differences from the Pages build. Never send hidden card copy.
create function public.gallery_catalog()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, case when item->'hidden' = 'true' then '{"hidden":true}'::jsonb
    else item end), '{}')
  from (select k, (catalog->k) || v as item from gallery_private.curation,
    lateral jsonb_each(changes) as patch(k,v) where catalog ? k) as published
$$;

create function public.gallery_editor()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not gallery_private.can_edit() then raise insufficient_privilege; end if;
  return (select jsonb_build_object('revision', revision, 'entries',
    (select jsonb_object_agg(k, v || coalesce(changes->k, '{}')) from jsonb_each(catalog) as src(k,v)))
    from gallery_private.curation);
end
$$;

create function gallery_private.validate_card(card jsonb, categories jsonb, tags jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  field text;
  lang text;
  val text;
begin
  if card = 'null' then return; end if;
  if jsonb_typeof(card) <> 'object' or card = '{}' or
     card - array['title','summary','image','category','tags'] <> '{}' then raise invalid_parameter_value; end if;
  foreach field in array array['title','summary'] loop
    if not card ? field then continue; end if;
    if jsonb_typeof(card->field) <> 'object' or (card->field) - array['zh','en'] <> '{}' then
      raise invalid_parameter_value;
    end if;
    foreach lang in array array['zh','en'] loop
      val := card->field->>lang;
      if jsonb_typeof(card->field->lang) is distinct from 'string' or val !~ '[^[:space:]]'
        or length(val) > (case when field = 'title' then 120 else 600 end)
        or translate(val, E'\t\n\r', '') ~ '[[:cntrl:]]' then raise invalid_parameter_value; end if;
    end loop;
  end loop;
  if card ? 'category' and (jsonb_typeof(card->'category') <> 'string'
    or not categories ? (card->>'category')) then raise invalid_parameter_value; end if;
  if card ? 'tags' and (jsonb_typeof(card->'tags') <> 'array' or jsonb_array_length(card->'tags') > 32
    or not tags @> (card->'tags')) then raise invalid_parameter_value; end if;
  if card ? 'image' then
    val := card->>'image';
    if jsonb_typeof(card->'image') <> 'string' or length(val) not between 1 and 2048
      or val ~ '[[:space:][:cntrl:]\\]' or val ~* '%(2e|2f|5c|3a)'
      or (val !~* '^https://[^/?#@]+([/?#]|$)' and
        (val ~ '^[/#?]' or val ~ '^[a-zA-Z][a-zA-Z0-9+.-]*:' or val ~ '(^|/)\.\.(/|[?#]|$)'))
    then raise invalid_parameter_value; end if;
  end if;
end
$$;

create function public.gallery_publish(expected uuid, edits jsonb)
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
  update gallery_private.curation set changes = settings.changes, revision = gen_random_uuid();
  return public.gallery_editor();
end
$$;

revoke all on function gallery_private.can_edit(), gallery_private.validate_card(jsonb,jsonb,jsonb),
  public.gallery_catalog(), public.gallery_editor(), public.gallery_publish(uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.gallery_catalog() to anon, authenticated;
grant execute on function public.gallery_editor(), public.gallery_publish(uuid,jsonb) to authenticated;
commit;
