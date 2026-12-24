import { randomUUID } from 'node:crypto';

const [owner, editor, other, legacy] = Array.from({ length: 4 }, () => randomUUID());
const bootstrap = `
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth to authenticated;
  insert into auth.users values ('${owner}'), ('${editor}'), ('${other}');
`;

export { bootstrap, owner, editor, other, legacy };
