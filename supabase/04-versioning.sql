-- Install before deploying the new client. Existing rows start at version 1.
begin;
set local lock_timeout = '5s';
alter table public.babies
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();
alter table public.growth_records
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();
create index if not exists growth_records_baby_date_idx on public.growth_records(baby_id,date);

create or replace function growth_private.bump_version()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  new.version := old.version + 1;
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function growth_private.bump_version() from public, anon, authenticated;
drop trigger if exists growth_version on public.babies;
create trigger growth_version before update on public.babies
  for each row execute function growth_private.bump_version();
drop trigger if exists growth_version on public.growth_records;
create trigger growth_version before update on public.growth_records
  for each row execute function growth_private.bump_version();

-- Same lock order as manage_baby/import_baby. Serialize the CSV date check with
-- manual writes, and check membership again after waiting for the baby lock.
create or replace function growth_private.write_growth(
  target uuid, action text, item uuid, expected integer, changes jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  result jsonb;
  measurement public.growth_records%rowtype;
begin
  if actor is null or not exists (select from public.baby_members
    where baby_id=target and user_id=actor) then
    return '{"status":"denied"}';
  end if;
  perform 1 from public.babies where id=target for update;
  perform 1 from public.baby_members where baby_id=target and user_id=actor for share;
  if not found then return '{"status":"denied"}'; end if;
  if jsonb_typeof(changes) is distinct from 'object' then raise exception 'Invalid changes'; end if;

  if action='profile' then
    if item is not null or changes - array['name','gender','birth_date','premature_birth_date','avatar'] <> '{}' then
      raise exception 'Invalid profile fields';
    end if;
    update public.babies b set
      name=case when changes ? 'name' then changes->>'name' else b.name end,
      gender=case when changes ? 'gender' then changes->>'gender' else b.gender end,
      birth_date=case when changes ? 'birth_date' then (changes->>'birth_date')::date else b.birth_date end,
      premature_birth_date=case when changes ? 'premature_birth_date' then (changes->>'premature_birth_date')::date else b.premature_birth_date end,
      avatar=case when changes ? 'avatar' then changes->>'avatar' else b.avatar end
    where b.id=target and b.version=expected
    returning jsonb_build_object('id',id,'version',version,'updated_at',updated_at) into result;
  elsif action='delete' then
    delete from public.growth_records where baby_id=target and id=item and version=expected
    returning jsonb_build_object('id',id) into result;
  elsif action in ('add','import','update','import_update') then
    if changes - array['date','weight','height','head_circumference'] <> '{}' then
      raise exception 'Invalid measurement fields';
    end if;
    if action in ('add','import') then
      if item is not null or expected is not null then raise exception 'Invalid new record'; end if;
    else
      select * into measurement from public.growth_records
        where baby_id=target and id=item and version=expected for update;
      if not found then return '{"status":"conflict"}'; end if;
    end if;
    measurement := jsonb_populate_record(measurement,changes);
    if action in ('import','import_update') and exists (
      select from public.growth_records r where r.baby_id=target and r.date=measurement.date
        and r.id is distinct from item
    ) then return '{"status":"conflict"}'; end if;

    if action in ('add','import') then
      insert into public.growth_records(baby_id,date,weight,height,head_circumference)
        values(target,measurement.date,measurement.weight,measurement.height,measurement.head_circumference)
        returning jsonb_build_object('id',id,'version',version,'updated_at',updated_at) into result;
    else
      update public.growth_records set date=measurement.date, weight=measurement.weight,
        height=measurement.height, head_circumference=measurement.head_circumference
        where baby_id=target and id=item and version=expected
        returning jsonb_build_object('id',id,'version',version,'updated_at',updated_at) into result;
    end if;
  else
    raise exception 'Unknown operation';
  end if;
  if result is null then return '{"status":"conflict"}'; end if;
  return result || '{"status":"ok"}'::jsonb;
end $$;

create or replace function public.write_growth(
  target uuid, action text, item uuid, expected integer, changes jsonb
) returns jsonb language sql security invoker set search_path='' as $$
  select growth_private.write_growth(target,action,item,expected,changes)
$$;
revoke all on function public.write_growth(uuid,text,uuid,integer,jsonb),
  growth_private.write_growth(uuid,text,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.write_growth(uuid,text,uuid,integer,jsonb),
  growth_private.write_growth(uuid,text,uuid,integer,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
