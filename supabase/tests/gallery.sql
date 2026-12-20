-- Run in a disposable project after applying the schema and catalog sync.
begin;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002');
insert into gallery_private.effects(effect) values ('skills:test-alpha'),('skills:test-beta');
set local role anon;
do $$
begin
  perform public.gallery_ranking();
  begin
    perform public.gallery_mine('10000000-0000-4000-8000-000000000001');
    raise exception 'anonymous read allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gallery_set_mark('10000000-0000-4000-8000-000000000001','like',array['skills:test-alpha'],true);
    raise exception 'anonymous write allowed';
  exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","app_metadata":{"provider":"email"}}';
do $$
begin
  perform public.gallery_set_mark(auth.uid(),'like',array['skills:test-alpha'],true);
  raise exception 'non-GitHub write allowed';
exception when insufficient_privilege then null;
end $$;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","app_metadata":{"provider":"github"}}';
do $$
declare
  me uuid := auth.uid();
  other_user uuid := '10000000-0000-4000-8000-000000000002';
begin
  begin
    perform * from gallery_private.marks;
    raise exception 'raw rows accessible';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gallery_set_mark(other_user,'like',array['skills:test-alpha'],true);
    raise exception 'forged owner';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gallery_mine(other_user);
    raise exception 'another account readable';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gallery_set_mark(me,'favorite',array['skills:test-alpha','skills:unknown-test'],true);
    raise exception 'unknown item accepted';
  exception when invalid_parameter_value then null; end;
  assert public.gallery_mine(me) = '{"favorites":[],"likes":[]}'::jsonb;
  perform public.gallery_set_mark(me,'favorite',array['skills:test-alpha','skills:test-beta'],true);
  perform public.gallery_set_mark(me,'favorite',array['skills:test-beta'],true);
  assert jsonb_array_length(public.gallery_mine(me)->'favorites') = 2;
  perform public.gallery_set_mark(me,'favorite',array['skills:test-alpha'],false);
  assert public.gallery_mine(me)->'favorites' = '["skills:test-beta"]'::jsonb;
  perform public.gallery_set_mark(me,'like',array['skills:test-alpha'],true);
  assert public.gallery_set_mark(me,'like',array['skills:test-alpha'],true) = '[1,1]'::jsonb;
  assert not (public.gallery_ranking() ? 'skills:test-beta');
end $$;
reset role;
update gallery_private.marks set created_at = now() - interval '8 days' where effect = 'skills:test-alpha';
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","app_metadata":{"provider":"github"}}';
do $$
begin
  assert public.gallery_mine(auth.uid()) = '{"favorites":[],"likes":[]}'::jsonb;
  perform public.gallery_set_mark(auth.uid(),'like',array['skills:test-alpha'],true);
  assert public.gallery_ranking()->'skills:test-alpha' = '[1,2]'::jsonb;
  perform public.gallery_set_mark(auth.uid(),'like',array['skills:test-alpha'],false);
  assert public.gallery_ranking()->'skills:test-alpha' = '[0,1]'::jsonb;
  assert public.gallery_mine(auth.uid()) = '{"favorites":[],"likes":[]}'::jsonb;
end $$;
reset role;
update gallery_private.effects set listed = false where effect = 'skills:test-alpha';
set local role authenticated;
do $$
begin
  assert not (public.gallery_ranking() ? 'skills:test-alpha');
  perform public.gallery_set_mark(auth.uid(),'like',array['skills:test-alpha'],true);
  raise exception 'unlisted effect accepted';
exception when invalid_parameter_value then null;
end $$;
rollback;
