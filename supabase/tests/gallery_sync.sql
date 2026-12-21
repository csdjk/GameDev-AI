-- Isolated database only. No GitHub requests are made.
begin;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001');
update gallery_private.curation set editor = '10000000-0000-4000-8000-000000000001',
  catalog = '{"skills:a":{"hidden":false},"skills:b":{"hidden":false}}',
  changes = '{}', export_token_hash = sha256(convert_to('fixture','UTF8'));
set local role anon;
do $$ begin
  begin perform public.gallery_sync_status(); raise exception 'anonymous status';
  exception when insufficient_privilege then null; end;
  begin perform public.gallery_sync_now(); raise exception 'anonymous dispatch';
  exception when insufficient_privilege then null; end;
  begin perform public.gallery_sync_report('wrong',1,'success','{"hidden":[],"cards":{}}');
    raise exception 'forged success';
  exception when insufficient_privilege then null; end;
  begin perform public.gallery_sync_report('fixture',1,'success',null); raise exception 'missing file';
  exception when invalid_parameter_value then null; end;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","app_metadata":{"provider":"github"}}';
do $$ begin
  begin perform public.gallery_sync_status(); raise exception 'non-owner status';
  exception when insufficient_privilege then null; end;
  begin perform public.gallery_sync_now(); raise exception 'non-owner dispatch';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","app_metadata":{"provider":"github"}}';
do $$ begin
  assert public.gallery_sync_status()->'pending' = 'null'::jsonb;
  perform public.gallery_publish((public.gallery_editor()->>'revision')::uuid,
    '[{"key":"skills:a","hidden":true,"card":{"title":{"zh":"测试","en":"Test"}}},{"key":"skills:b","card":null}]');
end $$;
reset role;
update gallery_private.github_sync set requested_run=2, requested_at=now();
set local role anon;
select public.gallery_sync_report('fixture',1,'success','{"hidden":[],"cards":{"skills:b":{"tags":[]}}}');
set local role authenticated;
do $$ begin
  assert public.gallery_sync_status()->>'state' = 'running';
  assert public.gallery_sync_now()->>'state' = 'running';
  assert public.gallery_sync_status()->>'pending' = '2';
end $$;
set local role anon;
select public.gallery_sync_report('fixture',2,'failure',null);
set local role authenticated;
do $$ begin
  assert public.gallery_sync_status()->>'state' = 'failed';
  assert public.gallery_sync_status()->>'pending' = '2';
  assert public.gallery_sync_status()->>'syncedAt' is not null;
end $$;
set local role anon;
select public.gallery_sync_report('fixture',3,'success',
  '{"hidden":["skills:a"],"cards":{"skills:a":{"title":{"en":"Test","zh":"测试"}}}}');
set local role authenticated;
do $$ begin
  assert public.gallery_sync_status()->>'state' = 'idle';
  assert public.gallery_sync_status()->>'pending' = '0';
  perform public.gallery_publish((public.gallery_editor()->>'revision')::uuid,
    '[{"key":"skills:a","hidden":false}]');
  assert public.gallery_sync_status()->>'pending' = '1';
end $$;
rollback;
