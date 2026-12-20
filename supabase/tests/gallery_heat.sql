-- Run only on an isolated database after the gallery migrations.
begin;
insert into gallery_private.effects(effect, copies) values
  ('skills:test-heat', 12), ('skills:test-second', 0), ('skills:test-hidden', 0);
update gallery_private.effects set listed = false where effect = 'skills:test-hidden';
insert into gallery_private.copy_days(day, effect, copies) values
  ((now() at time zone 'UTC')::date - 7, 'skills:test-heat', 9),
  ((now() at time zone 'UTC')::date - 6, 'skills:test-heat', 3);
set local role anon;
do $$
declare
  visitor uuid := gen_random_uuid();
  item text := 'skills:test-heat';
begin
  assert public.gallery_heat()->'stats'->item = '{"week":3,"total":12}'::jsonb;
  assert public.gallery_copy(item, visitor) = '{"week":4,"total":13,"counted":true}'::jsonb;
  assert public.gallery_copy(item, visitor) = '{"week":4,"total":13,"counted":false}'::jsonb;
  assert public.gallery_copy('skills:test-second', visitor)->>'counted' = 'true';
  assert public.gallery_copy(item, gen_random_uuid())->>'total' = '14';
  assert public.gallery_heat()->'stats'->item = '{"week":5,"total":14}'::jsonb;
  begin
    perform * from gallery_private.copy_visits;
    raise exception 'private visits exposed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gallery_copy('skills:test-hidden', visitor);
    raise exception 'unlisted item accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.gallery_copy('skills:invalid', visitor);
    raise exception 'invalid item accepted';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;
update gallery_private.effects set listed = false where effect = 'skills:test-heat';
set local role authenticated;
do $$
begin
  assert not (public.gallery_heat()->'stats' ? 'skills:test-heat');
  for i in 1..177 loop
    perform public.gallery_copy('skills:test-second', gen_random_uuid());
  end loop;
  begin
    perform public.gallery_copy('skills:test-second', gen_random_uuid());
    raise exception 'rate limit not applied';
  exception when sqlstate 'PT429' then null; end;
end $$;
rollback;
