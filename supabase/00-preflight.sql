-- Read-only. In SQL Editor run each SELECT separately to see every result.
select table_schema, table_name, column_name, data_type, column_default, is_nullable
from information_schema.columns
where (table_schema='public' and table_name in ('babies','growth_records','baby_members'))
   or table_schema='growth_private'
order by table_schema, table_name, ordinal_position;

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies where schemaname='public'
  and tablename in ('babies','growth_records','baby_members');

select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='growth_private' or (n.nspname='public'
  and p.proname in ('create_baby','manage_baby','import_baby'));

-- Existing installations only. Compare with 03-verify.sql.
-- select (select count(*) from public.babies) as babies,
--        (select count(*) from public.growth_records) as records;
