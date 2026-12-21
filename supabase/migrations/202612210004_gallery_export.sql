begin;

-- The Actions reader can export published overrides, including edits made
-- while unlisted. It has no editor session or access to engagement data.
alter table gallery_private.curation add column export_token_hash bytea;

create function public.gallery_export(reader_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  patches jsonb;
begin
  select (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
          from jsonb_each(changes) as patch(k, v) where catalog ? k)
    into patches
    from gallery_private.curation
    where export_token_hash = sha256(convert_to(reader_token, 'UTF8'));
  if not found then raise insufficient_privilege; end if;
  return patches;
end
$$;

revoke all on function public.gallery_export(text) from public, anon, authenticated;
grant execute on function public.gallery_export(text) to anon;
commit;
