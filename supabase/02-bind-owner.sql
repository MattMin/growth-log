-- SQL Editor only. Repeat for each verified legacy baby. Never expose as an RPC.
do $$
declare
  target uuid := 'REPLACE_BABY_UUID';
  verified_user uuid := 'REPLACE_AUTH_USER_UUID';
begin
  perform 1 from public.babies where id=target for update;
  if not found or not exists(select from auth.users where id=verified_user) then
    raise exception 'Unknown baby or user';
  end if;
  if exists(select from public.baby_members where baby_id=target and role='owner'
            and user_id<>verified_user) then
    raise exception 'Already assigned to another owner';
  end if;
  insert into public.baby_members(baby_id,user_id,role)
    values(target,verified_user,'owner')
    on conflict(baby_id,user_id) do update set role='owner';
end $$;
