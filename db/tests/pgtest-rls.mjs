import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
const db = new PGlite()
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public to authenticated, anon;
create schema if not exists auth; create schema if not exists storage;
create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text unique,
  encrypted_password text, email_confirmed_at timestamptz, created_at timestamptz, updated_at timestamptz,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb);
create table auth.identities (id uuid primary key, user_id uuid, provider_id text, identity_data jsonb, provider text,
  last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create or replace function crypt(pw text, salt text) returns text language sql immutable as $$ select 'h:'||md5(pw||salt) $$;
create or replace function gen_salt(kind text) returns text language sql volatile as $$ select md5(random()::text) $$;
`)
await db.exec(fs.readFileSync('db/01_schema.sql','utf8').replace(/create extension if not exists pgcrypto;/i,''))
await db.exec(fs.readFileSync('db/02_seed.sql','utf8'))
// grant table privileges like Supabase does
await db.exec(`grant usage on schema public to authenticated, anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;
grant execute on all functions in schema public to authenticated;`)

const ids = (await db.query(`select username, id, role from profiles`)).rows
const mosaed = ids.find(u=>u.username==='mosaed')
const marwan = ids.find(u=>u.username==='marwan')

async function asUser(u, label, sql, expectFail=false) {
  await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select '${u.id}'::uuid $$;`)
  await db.exec(`set role authenticated;`)
  try {
    const r = await db.query(sql)
    console.log(`${expectFail?'UNEXPECTED-OK':'OK'} [${label}] rows=${r.rows.length}`, JSON.stringify(r.rows).slice(0,200))
  } catch (e) {
    console.log(`${expectFail?'BLOCKED-AS-EXPECTED':'ERR'} [${label}] ${e.message}`)
  } finally {
    await db.exec(`reset role;`)
  }
}

await asUser(mosaed, 'assistant sees in-docs', `select count(*) from documents where doc_type='in'`)
await asUser(mosaed, 'assistant sees waste-docs (should be 0)', `select count(*) from documents where doc_type='waste'`)
await asUser(mosaed, 'assistant inserts waste (should fail)', `insert into documents (doc_type, doc_no) values ('waste','X-1')`, true)
await asUser(mosaed, 'assistant inserts in (should pass)', `insert into documents (doc_type, doc_no, created_by_name) values ('in','TEST-1','مساعد')`)
await asUser(mosaed, 'assistant reads profiles (only self)', `select username from profiles`)
await asUser(mosaed, 'assistant reads user_permissions (only self)', `select count(*) from user_permissions`)
await asUser(mosaed, 'assistant reads audit (should be 0)', `select count(*) from audit_log`)
await asUser(mosaed, 'assistant updates settings (should fail)', `update settings set company_name='hack'`, true)
await asUser(marwan, 'admin reads all docs', `select count(*) from documents`)
await asUser(marwan, 'admin reads profiles', `select count(*) from profiles`)
await asUser(marwan, 'admin reads audit', `select count(*) from audit_log`)
await asUser(marwan, 'admin inserts waste', `insert into documents (doc_type, doc_no) values ('waste','W-1')`)
