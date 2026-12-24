-- OPTIONAL, SQL Editor only. Replace all three placeholders after a backup and review.
-- Preserve the oldest UUID and archive the complete original rows, including the survivor.
begin;
set local lock_timeout = '5s';
create table if not exists growth_private.merge_history (
  batch uuid primary key default gen_random_uuid(),
  merged_at timestamptz not null default now(),
  survivor uuid not null,
  originals jsonb not null
);
alter table growth_private.merge_history enable row level security;
revoke all on growth_private.merge_history from public,anon,authenticated;
do $$
declare
  target uuid := 'REPLACE_BABY_UUID';
  day_to_merge date := 'REPLACE_DATE';
  reviewed jsonb := 'REPLACE_SNAPSHOT';
  live jsonb; originals jsonb; keep uuid; conflict boolean;
  w numeric; h numeric; hc numeric;
begin
  perform 1 from public.babies where id=target for update;
  perform 1 from public.growth_records where baby_id=target and date=day_to_merge for update;
  select jsonb_object_agg(id::text,version),jsonb_agg(to_jsonb(r) order by created_at,id),
    count(distinct weight)>1 or count(distinct height)>1 or count(distinct head_circumference)>1,
    max(weight),max(height),max(head_circumference)
  into live,originals,conflict,w,h,hc
  from public.growth_records r where baby_id=target and date=day_to_merge;
  if live is distinct from reviewed or jsonb_array_length(originals)<2 or conflict then
    raise exception 'Changed, missing or conflicting measurements. Recheck 06.';
  end if;
  keep := (originals->0->>'id')::uuid;
  insert into growth_private.merge_history(survivor,originals) values(keep,originals);
  update public.growth_records set weight=w,height=h,head_circumference=hc where id=keep;
  delete from public.growth_records where baby_id=target and date=day_to_merge
    and id<>keep and reviewed ? id::text;
end $$;
commit;
