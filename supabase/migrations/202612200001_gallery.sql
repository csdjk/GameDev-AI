-- Only the three RPCs are exposed. No client has direct access to the tables.
begin;
create schema gallery_private;
revoke all on schema gallery_private from public, anon, authenticated;

create table gallery_private.effects (
  effect text primary key,
  listed boolean not null default true
);
create table gallery_private.marks (
  owner_id uuid not null references auth.users(id) on delete cascade,
  effect text not null references gallery_private.effects(effect),
  kind text not null check (kind in ('like', 'favorite')),
  created_at timestamptz not null default now(),
  primary key (owner_id, effect, kind)
);
create index gallery_recent_likes on gallery_private.marks (effect, created_at)
  where kind = 'like';
alter table gallery_private.effects enable row level security;
alter table gallery_private.marks enable row level security;
revoke all on all tables in schema gallery_private from public, anon, authenticated;

-- Public results contain only totals for listed effects. Never expose who voted.
create function public.gallery_ranking()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(effect, jsonb_build_array(recent, total)), '{}'::jsonb)
  from (
    select effect, count(*) filter (where created_at >= now() - interval '7 days') as recent,
      count(*) as total
    from gallery_private.marks join gallery_private.effects using (effect)
    where kind = 'like' and listed group by effect
  ) as counts
$$;

create function public.gallery_mine(account uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from account then
    raise insufficient_privilege;
  end if;
  return (select jsonb_build_object(
    'likes', coalesce(jsonb_agg(effect) filter (where kind = 'like'), '[]'::jsonb),
    'favorites', coalesce(jsonb_agg(effect) filter (where kind = 'favorite'), '[]'::jsonb))
    from gallery_private.marks join gallery_private.effects using (effect)
    where owner_id = account and listed);
end
$$;

-- Set the desired state so duplicate requests cannot toggle it back. Only
-- favorites may be submitted in batches, for explicit guest imports.
create function public.gallery_set_mark(account uuid, action text, items text[], selected boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from account
    or (auth.jwt()->'app_metadata'->>'provider') is distinct from 'github' then
    raise insufficient_privilege;
  end if;
  if action is null or action not in ('favorite','like') or selected is null
    or items is null or cardinality(items) not between 1 and 500
    or (action = 'like' and cardinality(items) <> 1)
    or exists (select 1 from unnest(items) as i(key)
      where not exists (select from gallery_private.effects where listed and effect = i.key)) then
    raise invalid_parameter_value;
  end if;
  if selected then
    insert into gallery_private.marks(owner_id, effect, kind)
      select account, unnest(items), action on conflict do nothing;
  else
    delete from gallery_private.marks
      where owner_id = account and kind = action and effect = any(items);
  end if;
  if action = 'like' then
    return (select jsonb_build_array(
      count(*) filter (where created_at >= now() - interval '7 days'), count(*))
      from gallery_private.marks where kind = 'like' and effect = items[1]);
  end if;
  return 'true'::jsonb;
end
$$;

revoke all on function public.gallery_ranking(), public.gallery_mine(uuid),
  public.gallery_set_mark(uuid,text,text[],boolean) from public, anon, authenticated;
grant execute on function public.gallery_ranking() to anon, authenticated;
grant execute on function public.gallery_mine(uuid), public.gallery_set_mark(uuid,text,text[],boolean) to authenticated;
commit;
