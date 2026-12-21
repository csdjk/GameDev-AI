begin;

-- Requires Supabase Vault and the http extension in the extensions schema.
-- Do not allow the browser to choose the repository, workflow, ref or inputs.
create function public.gallery_sync_now()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  previous gallery_private.github_sync;
  token text;
  response record;
  job bigint;
begin
  if not gallery_private.can_edit() then raise insufficient_privilege; end if;
  select * into strict previous from gallery_private.github_sync for update;
  if previous.requested_run is not null and previous.requested_at > now() - interval '7 minutes' then
    return public.gallery_sync_status();
  end if;

  select decrypted_secret into strict token from vault.decrypted_secrets
    where name = 'gallery_github_dispatch';
  select status, content into strict response from extensions.http((
    'POST',
    'https://api.github.com/repos/csdjk/GameDev-AI/actions/workflows/sync-gallery.yml/dispatches',
    array[
      extensions.http_header('Authorization', 'Bearer ' || token),
      extensions.http_header('User-Agent', 'GameDev-AI-gallery'),
      extensions.http_header('Accept', 'application/vnd.github+json'),
      extensions.http_header('X-GitHub-Api-Version', '2026-03-10')
    ],
    'application/json', '{"ref":"main"}'
  )::extensions.http_request);
  if response.status <> 200 then
    raise exception 'GitHub dispatch failed (HTTP %)', response.status;
  end if;
  job := (response.content::jsonb->>'workflow_run_id')::bigint;
  if job is null or job <= 0 then raise exception 'Missing GitHub run ID'; end if;
  update gallery_private.github_sync set requested_at = clock_timestamp(), requested_run = job
    where singleton;
  return public.gallery_sync_status();
end
$$;

revoke all on function public.gallery_sync_now() from public, anon, authenticated;
grant execute on function public.gallery_sync_now() to authenticated;
commit;
