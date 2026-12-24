-- Read only. Review ONE group at a time. The snapshot pins every ID and version.
select baby_id, date, count(*) as row_count,
  case when count(distinct weight)>1 or count(distinct height)>1 or count(distinct head_circumference)>1
    then 'conflict'
    when count(distinct (weight,height,head_circumference))=1 then 'identical'
    else 'complementary' end as classification,
  jsonb_object_agg(id::text,version) as snapshot,
  jsonb_agg(jsonb_build_object('id',id,'weight',weight,'height',height,'head',head_circumference)
    order by created_at,id) as measurements
from public.growth_records
group by baby_id,date having count(*)>1 order by baby_id,date;
