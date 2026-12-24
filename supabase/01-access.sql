-- Run as postgres in the SQL Editor during a maintenance window. One transaction.
begin;
set local lock_timeout = '5s';
-- Replaying this bootstrap after 04 would reopen direct writes and revoke the new RPC.
do $$
begin
  if to_regprocedure('public.write_growth(uuid,text,uuid,integer,jsonb)') is not null then
    raise exception 'Versioning is installed. Do not re-run 01-access.sql.';
  end if;
end $$;
create table if not exists public.babies (
  id uuid primary key default gen_random_uuid(),
  name text not null, birth_date date not null,
  gender text not null check (gender in ('male','female')),
  premature_birth_date date, avatar text, created_at timestamptz default now()
);
create table if not exists public.growth_records (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references public.babies(id) on delete cascade,
  date date not null, weight numeric, height numeric, head_circumference numeric,
  created_at timestamptz default now()
);
create index if not exists idx_growth_records_baby_id on public.growth_records(baby_id);

-- Only the signed-in user's own memberships are visible over the Data API.
create table if not exists public.baby_members (
  baby_id uuid references public.babies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete restrict,
  role text not null check (role in ('owner','editor')),
  created_at timestamptz not null default now(),
  primary key (baby_id, user_id)
);
create unique index if not exists one_baby_owner on public.baby_members(baby_id) where role='owner';
create index if not exists baby_members_by_user on public.baby_members(user_id, baby_id);

create schema if not exists growth_private;
revoke all on schema growth_private from public, anon, authenticated;
grant usage on schema growth_private to authenticated;
create table if not exists growth_private.baby_shares (
  baby_id uuid references public.babies(id) on delete cascade,
  kind text check (kind in ('share','recovery')),
  token_hash bytea not null unique,
  expires_at timestamptz,
  primary key (baby_id, kind)
);
create table if not exists growth_private.attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bucket timestamptz not null, hits int not null
);
revoke all on growth_private.baby_shares, growth_private.attempts from public, anon, authenticated;
alter table growth_private.baby_shares enable row level security;
alter table growth_private.attempts enable row level security;

alter table public.babies enable row level security;
alter table public.growth_records enable row level security;
alter table public.baby_members enable row level security;
drop policy if exists "Allow all access to babies" on public.babies;
drop policy if exists "Allow all access to growth_records" on public.growth_records;
drop policy if exists own_membership on public.baby_members;
drop policy if exists member_read on public.babies;
drop policy if exists member_update on public.babies;
drop policy if exists member_records on public.growth_records;
-- Permissive policies are ORed. Refuse to silently coexist with custom policies.
do $$
begin
  if exists (select from pg_policies where schemaname='public'
    and tablename in ('babies','growth_records','baby_members')) then
    raise exception 'Unexpected growth policies. Review pg_policies before migration.';
  end if;
end $$;

revoke all on public.babies, public.growth_records, public.baby_members from public, anon, authenticated;
grant select on public.babies, public.growth_records, public.baby_members to authenticated;
grant update(name,birth_date,gender,premature_birth_date,avatar) on public.babies to authenticated;
grant insert(baby_id,date,weight,height,head_circumference),
      update(date,weight,height,head_circumference), delete on public.growth_records to authenticated;
create policy own_membership on public.baby_members for select to authenticated
  using (user_id = (select auth.uid()));
create policy member_read on public.babies for select to authenticated
  using (id in (select baby_id from public.baby_members));
create policy member_update on public.babies for update to authenticated
  using (id in (select baby_id from public.baby_members))
  with check (id in (select baby_id from public.baby_members));
create policy member_records on public.growth_records for all to authenticated
  using (baby_id in (select baby_id from public.baby_members))
  with check (baby_id in (select baby_id from public.baby_members));

-- Privileged operations live outside the exposed API schema. Never accept a caller UID.
create or replace function growth_private.create_baby(profile jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); result uuid;
begin
  if actor is null or nullif(btrim(profile->>'name'),'') is null then
    raise exception 'Missing identity or name';
  end if;
  insert into public.babies(name,birth_date,gender,premature_birth_date,avatar)
  values (profile->>'name',(profile->>'birth_date')::date,profile->>'gender',
          (profile->>'premature_birth_date')::date,profile->>'avatar') returning id into result;
  insert into public.baby_members(baby_id,user_id,role) values(result,actor,'owner');
  return result;
end $$;

-- Internal only. Two independent random UUIDs, no plaintext credential at rest.
create or replace function growth_private.issue(target uuid, purpose text)
returns text language plpgsql security invoker set search_path='' as $$
declare code text;
begin
  code := (case purpose when 'share' then 'S-' else 'R-' end) ||
    replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
  insert into growth_private.baby_shares(baby_id,kind,token_hash,expires_at)
    values(target,purpose,sha256(convert_to(code,'UTF8')),
           case when purpose='share' then clock_timestamp()+interval '24 hours' end)
    on conflict (baby_id,kind) do update
      set token_hash=excluded.token_hash, expires_at=excluded.expires_at;
  return code;
end $$;

-- Serialize changes per baby, then re-check ownership under the lock.
create or replace function growth_private.manage_baby(target uuid, operation text, member_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); editors jsonb;
begin
  if actor is null or not exists (select from public.baby_members
    where baby_id=target and user_id=actor and role='owner') then return null; end if;
  perform 1 from public.babies where id=target for update;
  if not exists (select from public.baby_members
    where baby_id=target and user_id=actor and role='owner') then return null; end if;
  if operation in ('share','recovery') then
    return jsonb_build_object('code',growth_private.issue(target,operation));
  elsif operation in ('remove','revoke') then
    if operation='remove' then
      delete from public.baby_members where baby_id=target and user_id=member_id and role='editor';
      if not found then return null; end if;
    end if;
    delete from growth_private.baby_shares where baby_id=target and kind='share';
  elsif operation is distinct from 'list' then return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',user_id,'since',created_at)
    order by created_at),'[]'::jsonb) into editors from public.baby_members
    where baby_id=target and role='editor';
  return jsonb_build_object('editors',editors);
end $$;

-- Invalid inputs return NULL so unsuccessful attempts also commit the rate counter.
create or replace function growth_private.import_baby(code text, operation text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid(); target uuid; duplicate_id uuid; attempts int;
  purpose text; fingerprint bytea; source public.babies%rowtype;
begin
  if actor is null then return null; end if;
  insert into growth_private.attempts as a(user_id,bucket,hits)
    values(actor,date_trunc('minute',clock_timestamp()),1)
    on conflict(user_id) do update set bucket=excluded.bucket,
      hits=case when a.bucket=excluded.bucket then a.hits+1 else 1 end
    returning hits into attempts;
  if attempts>30 or code is null or operation is null or operation not in
      ('preview','sync','copy','recover') then return null; end if;

  if code ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    -- A legacy UUID can only reopen a membership that already exists.
    if operation='recover' then return null; end if;
    target := code::uuid;
    if not exists (select from public.baby_members where baby_id=target and user_id=actor)
      then return null; end if;
  else
    purpose := case when operation='recover' then 'recovery' else 'share' end;
    if length(code)<>66 then return null; end if;
    fingerprint := sha256(convert_to(code,'UTF8'));
    select baby_id into target from growth_private.baby_shares
      where token_hash=fingerprint and kind=purpose;
    if not found then return null; end if;
  end if;

  select * into source from public.babies where id=target for update;
  if not found then return null; end if;
  if purpose is null then
    if not exists(select from public.baby_members where baby_id=target and user_id=actor)
      then return null; end if;
  elsif not exists(select from growth_private.baby_shares where baby_id=target
      and kind=purpose and token_hash=fingerprint
      and (expires_at is null or expires_at>clock_timestamp())) then return null;
  end if;
  if operation='preview' then return jsonb_build_object('name',source.name); end if;
  if purpose is not null then
    delete from growth_private.baby_shares where baby_id=target and kind=purpose;
  end if;
  if operation='recover' then
    delete from growth_private.baby_shares where baby_id=target;
    delete from public.baby_members where baby_id=target and role='owner';
    insert into public.baby_members(baby_id,user_id,role) values(target,actor,'owner')
      on conflict(baby_id,user_id) do update set role='owner';
    return jsonb_build_object('id',target,'code',growth_private.issue(target,'recovery'));
  elsif operation='copy' then
    insert into public.babies(name,birth_date,gender,premature_birth_date,avatar)
      values(source.name,source.birth_date,source.gender,source.premature_birth_date,source.avatar)
      returning id into duplicate_id;
    insert into public.baby_members(baby_id,user_id,role) values(duplicate_id,actor,'owner');
    insert into public.growth_records(baby_id,date,weight,height,head_circumference)
      select duplicate_id,date,weight,height,head_circumference
      from public.growth_records where baby_id=target;
    return jsonb_build_object('id',duplicate_id);
  else
    insert into public.baby_members(baby_id,user_id,role) values(target,actor,'editor')
      on conflict do nothing;
    return jsonb_build_object('id',target);
  end if;
end $$;

create or replace function public.create_baby(profile jsonb)
returns uuid language sql security invoker set search_path='' as $$
  select growth_private.create_baby(profile)
$$;
create or replace function public.manage_baby(target uuid, operation text, member_id uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
  select growth_private.manage_baby(target,operation,member_id)
$$;
create or replace function public.import_baby(code text, operation text)
returns jsonb language sql security invoker set search_path='' as $$
  select growth_private.import_baby(code,operation)
$$;
revoke all on all functions in schema growth_private from public, anon, authenticated;
revoke all on function public.create_baby(jsonb), public.manage_baby(uuid,text,uuid),
  public.import_baby(text,text) from public, anon, authenticated;
grant execute on function public.create_baby(jsonb), public.manage_baby(uuid,text,uuid),
  public.import_baby(text,text), growth_private.create_baby(jsonb),
  growth_private.manage_baby(uuid,text,uuid), growth_private.import_baby(text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
