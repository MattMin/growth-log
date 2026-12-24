-- Run AFTER deploying the new client. Old tabs must reload.
begin;
do $$
begin
  if not has_function_privilege('authenticated','public.write_growth(uuid,text,uuid,integer,jsonb)','EXECUTE')
    or not has_function_privilege('authenticated','growth_private.write_growth(uuid,text,uuid,integer,jsonb)','EXECUTE')
    then raise exception 'Install 04-versioning.sql first'; end if;
end $$;
revoke insert,update,delete on public.babies,public.growth_records from public,anon,authenticated;
-- 01 granted column-level writes, including an independent INSERT grant.
revoke update(name,birth_date,gender,premature_birth_date,avatar)
  on public.babies from public,anon,authenticated;
revoke insert(baby_id,date,weight,height,head_circumference),
  update(date,weight,height,head_circumference) on public.growth_records from public,anon,authenticated;
do $$
begin
  if exists (select from pg_class c join pg_namespace n on c.relnamespace=n.oid
    where n.nspname='public' and c.relname in ('babies','growth_records')
      and (has_any_column_privilege('authenticated',c.oid,'INSERT,UPDATE')
        or has_table_privilege('authenticated',c.oid,'DELETE'))) then
    raise exception 'Unexpected write privileges remain';
  end if;
end $$;
commit;
