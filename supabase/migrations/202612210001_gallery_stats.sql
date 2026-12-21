begin;

alter table gallery_private.effects add column views bigint not null default 0 check (views >= 0);

create table gallery_private.view_visits (
  day date not null,
  mark bytea not null,
  source_minute bytea not null,
  primary key (day, mark)
);
create index view_rate on gallery_private.view_visits(source_minute);
create table gallery_private.stats_readers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table gallery_private.view_visits enable row level security;
alter table gallery_private.stats_readers enable row level security;
revoke all on gallery_private.view_visits, gallery_private.stats_readers from public, anon, authenticated;

-- Only the server decides the UTC day. Never return private totals to writers.
create function public.gallery_view(item text, visitor uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  source text := coalesce(headers->>'cf-connecting-ip', split_part(headers->>'x-forwarded-for', ',', 1), 'unknown');
  bucket bytea := sha256(convert_to(source || ':' || floor(extract(epoch from now()) / 60)::text, 'UTF8'));
  fingerprint bytea;
begin
  if visitor is null or item is null or length(item) > 160
    or not exists (select from gallery_private.effects where effect = item and listed) then
    raise invalid_parameter_value;
  end if;
  fingerprint := sha256(convert_to('view:' || item || ':' || today::text || ':' || visitor::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended(encode(bucket, 'hex'), 1));
  if (select count(*) from gallery_private.view_visits where source_minute = bucket) >= 180 then
    raise sqlstate 'PT429' using message = 'View rate exceeded';
  end if;
  insert into gallery_private.view_visits(day, mark, source_minute)
    values (today, fingerprint, bucket) on conflict do nothing;
  if not found then return false; end if;
  update gallery_private.effects set views = views + 1 where effect = item and listed;
  if not found then raise invalid_parameter_value; end if;
  delete from gallery_private.view_visits where day < today;
  return true;
end
$$;

-- Only explicitly enrolled maintainers can read totals. No identities leave this function.
create function public.gallery_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->'app_metadata'->>'provider') is distinct from 'github'
    or not exists (select from gallery_private.stats_readers where user_id = auth.uid()) then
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
revoke all on function public.gallery_view(text,uuid), public.gallery_stats() from public, anon, authenticated;
grant execute on function public.gallery_view(text,uuid) to anon, authenticated;
grant execute on function public.gallery_stats() to authenticated;
commit;
