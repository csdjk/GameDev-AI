-- Run only in an isolated database initialized with gallery-schema.sql.
begin;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002');
insert into gallery_private.stats_readers values ('10000000-0000-4000-8000-000000000002');
update gallery_private.curation set editor = '10000000-0000-4000-8000-000000000001',
  catalog = '{"skills:test":{"hidden":false},"skills:other":{"hidden":true},"skills:required":{"hidden":false}}',
  protected_key = 'skills:required', changes = '{}', export_token_hash = null;
insert into gallery_private.effects(effect, copies) values ('skills:test', 7);
set local role anon;
do $$ begin
  begin perform public.gallery_export(null); raise exception 'export enabled by default';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update gallery_private.curation set export_token_hash = sha256(convert_to('test-only', 'UTF8'));
set local role anon;
do $$
begin
  assert public.gallery_catalog() = '{}'::jsonb;
  assert public.gallery_export('test-only') = '{}'::jsonb;
  begin perform public.gallery_export('wrong'); raise exception 'unauthorized export';
  exception when insufficient_privilege then null; end;
  begin perform public.gallery_editor(); raise exception 'anonymous editor read';
  exception when insufficient_privilege then null; end;
  begin perform public.gallery_publish(null,'[]'); raise exception 'anonymous write';
  exception when insufficient_privilege then null; end;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","app_metadata":{"provider":"github"},"user_metadata":{"manage":true}}';
do $$
begin
  assert not (public.gallery_mine(auth.uid()) ? 'manage');
  begin perform public.gallery_editor(); raise exception 'stats reader gained editor';
  exception when insufficient_privilege then null; end;
  begin perform public.gallery_publish(gen_random_uuid(),'[{"key":"skills:test","hidden":true}]'); raise exception 'unauthorized write';
  exception when insufficient_privilege then null; end;
  begin update gallery_private.curation set editor = auth.uid(); raise exception 'self enrollment';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","user_metadata":{"provider":"github"}}';
do $$
begin
  begin perform public.gallery_editor(); raise exception 'unverified login';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","app_metadata":{"provider":"github"}}';
do $$
declare
  previous uuid := (public.gallery_editor()->>'revision')::uuid;
  latest jsonb;
  invalid jsonb;
begin
  assert public.gallery_mine(auth.uid())->'manage' = 'true'::jsonb;
  latest := public.gallery_publish(previous, '[{"key":"skills:test","card":{"title":{"zh":"测试","en":"Test"},"category":"material"},"hidden":true}]');
  assert latest #>> '{entries,skills:test,card,title,en}' = 'Test';
  assert public.gallery_catalog()->'skills:test' = '{"hidden":true}'::jsonb;
  assert not has_function_privilege(current_user, 'public.gallery_export(text)', 'EXECUTE');
  assert public.gallery_publish(previous, '[{"key":"skills:test","hidden":false}]')->'conflict' = 'true'::jsonb;
  assert public.gallery_editor() = latest;
  begin perform public.gallery_view('skills:test',gen_random_uuid()); raise exception 'hidden interaction';
  exception when invalid_parameter_value then null; end;
  previous := (latest->>'revision')::uuid;
  for invalid in select value from jsonb_array_elements('[
    {"key":"skills:missing","hidden":true},{"key":"skills:required","hidden":true},
    {"key":"skills:test","hidden":false},{"key":"skills:other","hidden":"false"},
    {"key":"skills:other","card":{"image":"javascript:alert(1)"}},
    {"key":"skills:other","card":{"title":{"zh":"缺少英文"}}},
    {"key":"skills:other","card":{"tags":["invalid"]}},
    {"key":"skills:other","card":{"category":"unregistered"}},
    {"key":"skills:other","card":{"href":"https://example.org"}}
  ]') loop
    begin
      perform public.gallery_publish(previous, jsonb_build_array('{"key":"skills:test","hidden":false}'::jsonb,invalid));
      raise exception 'accepted invalid edit %', invalid;
    exception when invalid_parameter_value then null; end;
    assert public.gallery_editor() = latest;
  end loop;
  latest := public.gallery_publish(previous, '[{"key":"skills:test","hidden":false},{"key":"skills:other","hidden":false}]');
  assert public.gallery_catalog() #>> '{skills:test,card,title,en}' = 'Test';
  assert public.gallery_view('skills:other',gen_random_uuid());
  perform public.gallery_publish((latest->>'revision')::uuid, '[{"key":"skills:test","card":null}]');
  assert public.gallery_catalog() #> '{skills:test,card}' = 'null'::jsonb;
end $$;
reset role;
update gallery_private.curation set changes = changes ||
  '{"skills:other":{"hidden":true,"card":{"title":{"zh":"下架","en":"Hidden"}}},"skills:removed":{"hidden":true}}';
set local role anon;
do $$ begin
  assert public.gallery_catalog()->'skills:other' = '{"hidden":true}'::jsonb;
  assert public.gallery_export('test-only') = '{
    "skills:test":{"hidden":false,"card":null},
    "skills:other":{"hidden":true,"card":{"title":{"zh":"下架","en":"Hidden"}}}
  }'::jsonb;
end $$;
reset role;
do $$ begin
  assert (select listed and copies = 7 from gallery_private.effects where effect = 'skills:test');
end $$;
rollback;
