begin;

-- Both the account shortcut and the report check the caller, never a supplied ID.
create function gallery_private.can_read_stats()
returns boolean language sql stable set search_path = '' as $$
  select (auth.jwt()->'app_metadata'->>'provider') is not distinct from 'github'
    and exists (select from gallery_private.stats_readers where user_id = auth.uid())
$$;
revoke all on function gallery_private.can_read_stats() from public, anon, authenticated;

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
    || case when gallery_private.can_read_stats() then '{"stats":true}'::jsonb else '{}'::jsonb end;
end
$$;

create or replace function public.gallery_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not gallery_private.can_read_stats() then
    raise insufficient_privilege;
  end if;
  return (
    select coalesce(jsonb_object_agg(e.effect, jsonb_build_object(
      'views', e.views, 'likes', coalesce(m.likes, 0),
      'favorites', coalesce(m.favorites, 0), 'copies', e.copies, 'listed', e.listed
    )), '{}'::jsonb)
    from gallery_private.effects e
    left join (
      select effect, count(*) filter (where kind = 'like') as likes,
        count(*) filter (where kind = 'favorite') as favorites
      from gallery_private.marks group by effect
    ) m using (effect)
  );
end
$$;
commit;
