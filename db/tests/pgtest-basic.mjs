import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const db = new PGlite()

const boot = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema if not exists auth;
create schema if not exists storage;
create table if not exists auth.users (
  instance_id uuid, id uuid primary key, aud text, role text, email text unique,
  encrypted_password text, email_confirmed_at timestamptz, created_at timestamptz,
  updated_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb
);
create table if not exists auth.identities (
  id uuid primary key, user_id uuid, provider_id text, identity_data jsonb, provider text,
  last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz
);
create table if not exists storage.buckets (id text primary key, name text, public boolean);
create table if not exists storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create or replace function crypt(pw text, salt text) returns text language sql immutable as $$ select 'hashed:' || md5(pw || salt) $$;
create or replace function gen_salt(kind text) returns text language sql volatile as $$ select md5(random()::text) $$;
`
await db.exec(boot)

const schema = fs.readFileSync('db/01_schema.sql', 'utf8')
  .replace(/create extension if not exists pgcrypto;/i, '')
await db.exec(schema)
console.log('SCHEMA OK')

const seed = fs.readFileSync('db/02_seed.sql', 'utf8')
await db.exec(seed)
console.log('SEED OK')

const q = async (label, sql) => {
  try {
    const r = await db.query(sql)
    console.log(`--- ${label}`)
    console.log(JSON.stringify(r.rows).slice(0, 600))
  } catch (e) {
    console.log(`--- ${label} ERROR: ${e.message}`)
  }
}

await q('users', `select username, role, full_name from profiles order by username`)
await q('counts', `select (select count(*) from items) items, (select count(*) from documents) docs,
  (select count(*) from document_lines) lines, (select count(*) from stock_movements) movs`)
await q('stock sample', `select i.code, s.qty from item_stock s join items i on i.id=s.item_id order by i.code limit 5`)
await q('negative stock', `select count(*) from item_stock where qty < 0`)
await q('perms assistant', `select screen, can_view, can_add from user_permissions p join profiles pr on pr.id=p.user_id where pr.username='mosaed' order by screen`)
await q('doc no sample', `select doc_type, count(*), min(doc_no), max(doc_no) from documents group by 1`)
await q('dashboard in/out 30d', `select movement_type, sum(qty) from stock_movements where created_at >= now() - interval '30 days' group by 1`)
