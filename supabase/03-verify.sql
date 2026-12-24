-- Read-only, SQL Editor only. Run each SELECT separately.
select (select count(*) from public.babies) as babies,
       (select count(*) from public.growth_records) as records,
       (select count(*) from public.baby_members where role='owner') as owners;

-- Legacy babies awaiting manual verification. No names, records or credentials.
select b.id, b.created_at from public.babies b
where not exists(select from public.baby_members m where m.baby_id=b.id and m.role='owner')
order by b.created_at;

select c.relname, c.relrowsecurity as rls_enabled,
       has_any_column_privilege('anon', c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
       or has_table_privilege('anon',c.oid,'DELETE,TRUNCATE,TRIGGER') as anonymous_access,
       has_table_privilege('authenticated',c.oid,'TRUNCATE') as client_truncate
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('babies','growth_records','baby_members');

select tablename, policyname, roles, cmd from pg_policies
where schemaname='public' and tablename in ('babies','growth_records','baby_members');

select p.proname, p.prosecdef as elevated,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('create_baby','manage_baby','import_baby');
