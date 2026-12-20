-- Counters and deduplication stay private. Only successful prompt copies are reported.
begin;
alter table gallery_private.effects add column copies bigint not null default 0 check (copies >= 0);

create table gallery_private.copy_days (
  day date not null,
  effect text not null references gallery_private.effects(effect),
  copies bigint not null check (copies > 0),
  primary key (day, effect)
);
create table gallery_private.copy_visits (
  day date not null,
  mark bytea not null,
  source_minute bytea not null,
  primary key (day, mark)
);
create index copy_rate on gallery_private.copy_visits(source_minute);
alter table gallery_private.copy_days enable row level security;
alter table gallery_private.copy_visits enable row level security;
revoke all on gallery_private.copy_days, gallery_private.copy_visits from public, anon, authenticated;

-- Match the existing heat API and use UTC calendar days, including today.
create function public.gallery_heat()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stats', coalesce(jsonb_object_agg(e.effect,
    jsonb_build_object('total', e.copies, 'week', coalesce(recent.n, 0))), '{}'::jsonb))
  from gallery_private.effects e
  left join (
    select effect, sum(copies) as n from gallery_private.copy_days
    where day between (now() at time zone 'UTC')::date - 6 and (now() at time zone 'UTC')::date
    group by effect
  ) recent using (effect)
  where e.listed and e.copies > 0
$$;

create function public.gallery_copy(item text, visitor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  source text := coalesce(headers->>'cf-connecting-ip', split_part(headers->>'x-forwarded-for', ',', 1), 'unknown');
  bucket bytea := sha256(convert_to(source || ':' || floor(extract(epoch from now()) / 60)::text, 'UTF8'));
  fingerprint bytea;
  added boolean;
  lifetime bigint;
  recent bigint;
begin
  if visitor is null or item is null or length(item) > 160
    or not exists (select from gallery_private.effects where effect = item and listed) then
    raise invalid_parameter_value;
  end if;

  -- Scope visitor marks to a single day and effect. Never persist the IP or visitor ID.
  fingerprint := sha256(convert_to(item || ':' || today::text || ':' || visitor::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended(encode(bucket, 'hex'), 0));
  if (select count(*) from gallery_private.copy_visits where source_minute = bucket) >= 180 then
    raise sqlstate 'PT429' using message = 'Copy rate exceeded';
  end if;
  insert into gallery_private.copy_visits(day, mark, source_minute)
    values (today, fingerprint, bucket) on conflict do nothing;
  added := found;
  if added then
    update gallery_private.effects set copies = copies + 1 where effect = item and listed
      returning copies into strict lifetime;
    insert into gallery_private.copy_days as d(day, effect, copies)
      values (today, item, 1) on conflict (day, effect) do update set copies = d.copies + 1;
    delete from gallery_private.copy_visits where day < today;
    delete from gallery_private.copy_days where day < today - 6;
  else
    select copies into strict lifetime from gallery_private.effects where effect = item and listed;
  end if;
  select sum(copies) into recent from gallery_private.copy_days
    where effect = item and day between today - 6 and today;
  return jsonb_build_object('counted', added, 'total', lifetime, 'week', recent);
end
$$;

revoke all on function public.gallery_heat(), public.gallery_copy(text,uuid) from public, anon, authenticated;
grant execute on function public.gallery_heat(), public.gallery_copy(text,uuid) to anon, authenticated;
commit;
