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
await db.exec(fs.readFileSync('db/02_seed.sql','utf8'))
const q = async (label, sql, params) => {
  try { const r = await db.query(sql, params); console.log(`OK ${label}:`, JSON.stringify(r.rows).slice(0,400)) }
  catch (e) { console.log(`ERR ${label}: ${e.message}`) }
}
await q('counts', `select (select count(*) from items) items, (select count(*) from documents) docs, (select count(*) from document_lines) lines, (select count(*) from stock_movements) movs`)
await q('users', `select username, role from profiles order by username`)
await q('negative', `select count(*) neg from item_stock where qty < 0`)
await q('login', `select public.login_email('marwan') e1, public.login_email('مروان') e2, public.login_email('nobody') e3`)
await q('perms mosaed', `select screen, can_view, can_add, can_cancel from user_permissions p join profiles pr on pr.id=p.user_id where pr.username='mosaed' and can_view order by screen`)
await q('docno', `select public.next_doc_no('in') a, public.next_doc_no('in') b, public.next_doc_no('out') c`)
const item = (await db.query(`select id, code from items order by code limit 1`)).rows[0]
const before = (await db.query(`select qty from item_stock where item_id=$1`, [item.id])).rows[0].qty
const doc = (await db.query(`insert into documents (doc_type, doc_no, doc_date, status, section_id, created_by_name)
  values ('out', public.next_doc_no('out'), current_date, 'draft', (select id from production_sections limit 1), 'أمين المخزن') returning id`)).rows[0].id
await db.query(`insert into document_lines (document_id, item_id, qty) values ($1,$2,10)`, [doc, item.id])
await q('approve out', `select (public.approve_document($1)).status`, [doc])
const after = (await db.query(`select qty from item_stock where item_id=$1`, [item.id])).rows[0].qty
console.log('stock before/after out:', Number(before), Number(after))
await q('cancel out', `select (public.cancel_document($1,'اختبار')).status`, [doc])
const afterCancel = (await db.query(`select qty from item_stock where item_id=$1`, [item.id])).rows[0].qty
console.log('stock after cancel:', Number(afterCancel))
const doc2 = (await db.query(`insert into documents (doc_type, doc_no, doc_date, status, created_by_name)
  values ('out', public.next_doc_no('out'), current_date, 'draft', 'x') returning id`)).rows[0].id
await db.query(`insert into document_lines (document_id, item_id, qty) values ($1,$2,999999)`, [doc2, item.id])
await q('approve too much', `select (public.approve_document($1)).status`, [doc2])
const doc3 = (await db.query(`insert into documents (doc_type, doc_no, doc_date, status, created_by_name, supplier_id)
  values ('in', public.next_doc_no('in'), current_date, 'draft', 'x', (select id from suppliers limit 1)) returning id`)).rows[0].id
await db.query(`insert into document_lines (document_id, item_id, qty, line_kind) values ($1,$2,100,'normal'), ($1,$2,30,'return')`, [doc3, item.id])
await q('approve in+return', `select (public.approve_document($1)).status`, [doc3])
const afterIn = (await db.query(`select qty from item_stock where item_id=$1`, [item.id])).rows[0].qty
console.log('stock after in(+100/-30):', Number(afterIn), 'expected', Number(afterCancel)+70)
await q('audit', `select action, count(*) from audit_log group by 1`)
