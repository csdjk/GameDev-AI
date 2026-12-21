-- Run in an isolated project after all gallery migrations.
begin;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002');
insert into gallery_private.stats_readers(user_id) values ('10000000-0000-4000-8000-000000000001');
insert into gallery_private.effects(effect) values ('skills:view-one'), ('skills:view-two');
insert into gallery_private.effects(effect,listed) values ('skills:view-hidden',false);
set local role anon;
do $$
declare
  visitor uuid := gen_random_uuid();
begin
  assert public.gallery_view('skills:view-one',visitor);
  assert not public.gallery_view('skills:view-one',visitor);
  assert public.gallery_view('skills:view-one',gen_random_uuid());
  assert public.gallery_view('skills:view-two',visitor);
  assert public.gallery_copy('skills:view-one',visitor)->>'counted' = 'true';
  begin
    perform public.gallery_stats();
    raise exception 'anonymous stats exposed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gallery_view('skills:view-hidden',visitor);
    raise exception 'hidden view counted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.gallery_view('skills:unknown',visitor);
    raise exception 'unknown view counted';
  exception when invalid_parameter_value then null; end;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","app_metadata":{"provider":"github"}}';
do $$
begin
  assert not (public.gallery_mine(auth.uid()) ? 'stats');
  begin
    insert into gallery_private.stats_readers values (auth.uid());
    raise exception 'self enrollment allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gallery_stats();
    raise exception 'non-admin stats exposed';
  exception when insufficient_privilege then null; end;
  perform public.gallery_set_mark(auth.uid(),'like',array['skills:view-one'],true);
  perform public.gallery_set_mark(auth.uid(),'favorite',array['skills:view-one'],true);
end $$;

set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","app_metadata":{"provider":"github"}}';
do $$
begin
  assert public.gallery_mine(auth.uid())->'stats' = 'true'::jsonb;
  perform public.gallery_set_mark(auth.uid(),'favorite',array['skills:view-one'],true);
  assert public.gallery_stats()->'skills:view-one' =
    '{"views":2,"likes":1,"favorites":2,"copies":1,"listed":true}'::jsonb;
  perform public.gallery_set_mark(auth.uid(),'favorite',array['skills:view-one'],false);
  assert public.gallery_stats()->'skills:view-one'->>'favorites' = '1';
  assert public.gallery_stats()->'skills:view-two'->>'views' = '1';
  assert public.gallery_stats()->'skills:view-hidden'->>'listed' = 'false';
  begin
    perform * from gallery_private.view_visits;
    raise exception 'visit details exposed';
  exception when insufficient_privilege then null; end;
  for i in 1..177 loop
    perform public.gallery_view('skills:view-two',gen_random_uuid());
  end loop;
  begin
    perform public.gallery_view('skills:view-two',gen_random_uuid());
    raise exception 'rate limit not applied';
  exception when sqlstate 'PT429' then null; end;
end $$;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","user_metadata":{"provider":"github"}}';
do $$
begin
  assert not (public.gallery_mine(auth.uid()) ? 'stats');
  begin
    perform public.gallery_stats();
    raise exception 'unverified provider allowed';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
