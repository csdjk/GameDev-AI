begin;

create table gallery_private.github_sync (
  singleton boolean primary key default true check (singleton),
  synced_at timestamptz,
  snapshot jsonb,
  failed boolean not null default false,
  requested_at timestamptz,
  requested_run bigint
);
alter table gallery_private.github_sync enable row level security;
revoke all on gallery_private.github_sync from public, anon, authenticated;
insert into gallery_private.github_sync default values;

-- Actions reports the actual file after pushing (or verifying a no-op).
-- A concurrent edit must never be acknowledged by an earlier run.
create function public.gallery_sync_report(reader_token text, run_id bigint, outcome text, repository jsonb)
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
    requested_run = case when requested_run = run_id then null else requested_run end;
end
$$;

create function public.gallery_sync_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not gallery_private.can_edit() then raise insufficient_privilege; end if;
  return (select jsonb_build_object(
    'syncedAt', synced_at,
    'pending', case when snapshot is not null then (
      select count(*) from jsonb_each(changes) as p(k,v)
      where catalog ? k and (
        (v ? 'hidden' and (snapshot->'hidden' ? k) <> (v->>'hidden')::boolean)
        or (v ? 'card' and coalesce(snapshot->'cards'->k, 'null'::jsonb) <> v->'card')
      )
    ) end,
    'state', case
      when requested_run is not null and requested_at > now() - interval '7 minutes' then 'running'
      when requested_run is not null then 'unknown'
      when failed then 'failed'
      else 'idle' end)
    from gallery_private.github_sync cross join gallery_private.curation);
end
$$;

revoke all on function public.gallery_sync_report(text,bigint,text,jsonb), public.gallery_sync_status()
  from public, anon, authenticated;
grant execute on function public.gallery_sync_report(text,bigint,text,jsonb) to anon;
grant execute on function public.gallery_sync_status() to authenticated;
commit;
