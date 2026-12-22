import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
const db = new PGlite()
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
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
console.log('SCHEMA OK')
const seed = fs.readFileSync('db/02_seed.sql','utf8')
try { await db.exec(seed); console.log('SEED OK') }
catch (e) {
  console.log('SEED ERR:', e.message)
  console.log('position:', e.position, 'where:', e.where)
  if (e.position) console.log('CONTEXT>>>', seed.slice(Math.max(0, e.position-300), e.position+150))
}
