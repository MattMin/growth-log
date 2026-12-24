-- Read only. Run after 05. Each row should show positive versions, a trigger,
-- four false write flags, and a callable RPC for authenticated users only.
select c.relname,
  case c.relname when 'babies' then
    not exists(select from public.babies where version is null or version<1 or updated_at is null)
  else not exists(select from public.growth_records where version is null or version<1 or updated_at is null)
  end as valid_versions,
  exists(select from pg_trigger t where t.tgrelid=c.oid and t.tgname='growth_version'
         and t.tgenabled in ('O','A')) as version_trigger,
  has_any_column_privilege('authenticated',c.oid,'UPDATE') as direct_update,
  has_any_column_privilege('authenticated',c.oid,'INSERT') as direct_insert,
  has_table_privilege('authenticated',c.oid,'DELETE') as direct_delete,
  has_any_column_privilege('anon',c.oid,'INSERT,UPDATE') or
    has_table_privilege('anon',c.oid,'DELETE') as anon_write,
  has_function_privilege('authenticated','public.write_growth(uuid,text,uuid,integer,jsonb)','EXECUTE')
    and not has_function_privilege('anon','public.write_growth(uuid,text,uuid,integer,jsonb)','EXECUTE')
    and has_function_privilege('authenticated','growth_private.write_growth(uuid,text,uuid,integer,jsonb)','EXECUTE')
    and not has_function_privilege('anon','growth_private.write_growth(uuid,text,uuid,integer,jsonb)','EXECUTE')
    as rpc_permissions
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('babies','growth_records');
