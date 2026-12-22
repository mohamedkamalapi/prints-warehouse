-- =====================================================================
-- نظام مخزن المطبوعات – جلاسبي فارما
-- Schema + RLS + Functions  (Supabase / Postgres)
-- شغّل هذا الملف كامل في SQL Editor مرة واحدة
-- =====================================================================

create extension if not exists pgcrypto;

-- ============================ 1) الإعدادات ============================
create table if not exists public.settings (
  id                int primary key default 1 check (id = 1),
  company_name      text not null default 'جلاسبي فارما',
  logo_url          text,
  address           text,
  phone             text,
  default_min_qty   numeric(14,3) not null default 10,
  doc_prefix_in     text not null default 'IN',
  doc_prefix_out    text not null default 'OUT',
  doc_prefix_ret    text not null default 'RET',
  doc_prefix_waste  text not null default 'WST',
  doc_prefix_adj    text not null default 'ADJ',
  doc_start         int  not null default 1001,
  theme             text not null default 'light',
  language          text not null default 'ar',
  date_format       text not null default 'dd/MM/yyyy',
  primary_color     text not null default '#0F5132',
  updated_at        timestamptz not null default now()
);

-- ============================ 2) المستخدمون ============================
create table if not exists public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  username           text unique not null,
  full_name          text not null,
  phone              text,
  role               text not null default 'viewer'
                     check (role in ('admin','storekeeper','assistant','viewer')),
  is_active          boolean not null default true,
  sessions_revoked_at timestamptz,
  created_at         timestamptz not null default now()
);

create table if not exists public.user_permissions (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  screen     text not null check (screen in
             ('dashboard','inventory','incoming','outgoing','returns','suppliers','reports','settings','users')),
  can_view   boolean not null default false,
  can_add    boolean not null default false,
  can_edit   boolean not null default false,
  can_cancel boolean not null default false,
  can_export boolean not null default false,
  primary key (user_id, screen)
);

-- ============================ 3) البيانات الأساسية ============================
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  sort_order int  not null default 0,
  is_active  boolean not null default true
);

create table if not exists public.units (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  is_active boolean not null default true
);

create table if not exists public.production_sections (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  is_active boolean not null default true
);

create table if not exists public.waste_reasons (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  is_active boolean not null default true
);

create table if not exists public.return_reasons (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  is_active boolean not null default true
);

create table if not exists public.suppliers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text,
  notes      text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  barcode     text,
  name        text not null,
  category_id uuid references public.categories(id),
  unit_id     uuid references public.units(id),
  min_qty     numeric(14,3) not null default 0,
  image_url   text,
  notes       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists items_name_idx on public.items (name);
create index if not exists items_barcode_idx on public.items (barcode);

-- ============================ 4) المستندات والحركات ============================
create table if not exists public.doc_counters (
  doc_type text primary key,
  last_no  int not null
);

create table if not exists public.documents (
  id               uuid primary key default gen_random_uuid(),
  doc_type         text not null check (doc_type in ('in','out','ret_supplier','ret_production','waste','adjust')),
  doc_no           text not null,
  doc_date         date not null default current_date,
  status           text not null default 'draft' check (status in ('draft','approved','cancelled')),
  supplier_id      uuid references public.suppliers(id),
  section_id       uuid references public.production_sections(id),
  work_order       text,
  receiver         text,
  original_doc_no  text,
  reason           text,
  notes            text,
  created_by       uuid references public.profiles(id),
  created_by_name  text,
  approved_by      uuid references public.profiles(id),
  approved_by_name text,
  approved_at      timestamptz,
  cancelled_by     uuid references public.profiles(id),
  cancelled_by_name text,
  cancelled_at     timestamptz,
  cancel_reason    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (doc_type, doc_no)
);
create index if not exists documents_type_date_idx on public.documents (doc_type, doc_date desc);
create index if not exists documents_status_idx on public.documents (status);

create table if not exists public.document_lines (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  item_id     uuid not null references public.items(id),
  qty         numeric(14,3) not null check (qty > 0),
  line_kind   text not null default 'normal' check (line_kind in ('normal','return')),
  counted_qty numeric(14,3),
  notes       text,
  position    int not null default 0
);
create index if not exists document_lines_doc_idx on public.document_lines (document_id);

create table if not exists public.stock_movements (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid references public.documents(id) on delete cascade,
  item_id       uuid not null references public.items(id),
  qty           numeric(14,3) not null,
  movement_type text not null check (movement_type in ('in','out','ret_supplier','ret_production','waste','adjust')),
  doc_no        text,
  user_id       uuid references public.profiles(id),
  user_name     text,
  created_at    timestamptz not null default now()
);
create index if not exists movements_item_idx on public.stock_movements (item_id);
create index if not exists movements_created_idx on public.stock_movements (created_at desc);

create table if not exists public.audit_log (
  id         bigserial primary key,
  user_id    uuid,
  user_name  text,
  action     text not null,
  entity     text,
  entity_id  text,
  details    jsonb,
  device     text,
  created_at timestamptz not null default now()
);
create index if not exists audit_created_idx on public.audit_log (created_at desc);

-- ============================ 5) دوال الصلاحيات ============================
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active;
$$;

create or replace function public.has_perm(p_screen text, p_action text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text;
  v_ok   boolean;
begin
  if auth.uid() is null then return false; end if;
  select role into v_role from public.profiles where id = auth.uid() and is_active;
  if v_role is null then return false; end if;
  if v_role = 'admin' then return true; end if;
  select case p_action
           when 'view'   then can_view
           when 'add'    then can_add
           when 'edit'   then can_edit
           when 'cancel' then can_cancel
           when 'export' then can_export
           else false end
    into v_ok
  from public.user_permissions
  where user_id = auth.uid() and screen = p_screen;
  return coalesce(v_ok, false);
end $$;

create or replace function public.doc_screen(p_type text) returns text
language sql immutable as $$
  select case p_type
           when 'in'  then 'incoming'
           when 'out' then 'outgoing'
           else 'returns'
         end;
$$;

-- ============================ 6) الترقيم التلقائي ============================
create or replace function public.next_doc_no(p_type text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_start  int;
  v_prefix text;
  v_no     int;
begin
  select doc_start,
         case p_type
           when 'in' then doc_prefix_in
           when 'out' then doc_prefix_out
           when 'waste' then doc_prefix_waste
           when 'adjust' then doc_prefix_adj
           else doc_prefix_ret
         end
    into v_start, v_prefix
  from public.settings where id = 1;

  insert into public.doc_counters (doc_type, last_no)
  values (p_type, v_start - 1)
  on conflict (doc_type) do nothing;

  update public.doc_counters
     set last_no = last_no + 1
   where doc_type = p_type
  returning last_no into v_no;

  return v_prefix || '-' || v_no;
end $$;

-- ============================ 7) اعتماد وإلغاء المستند ============================
create or replace function public.doc_lines_json(p_doc uuid) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'item_id', l.item_id, 'item_code', i.code, 'item_name', i.name,
           'qty', l.qty, 'line_kind', l.line_kind, 'counted_qty', l.counted_qty
         ) order by l.position), '[]'::jsonb)
  from public.document_lines l join public.items i on i.id = l.item_id
  where l.document_id = p_doc;
$$;

create or replace function public.approve_document(p_id uuid) returns public.documents
language plpgsql security definer set search_path = public as $$
declare
  v_doc      public.documents;
  v_screen   text;
  v_line     record;
  v_delta    numeric;
  v_balance  numeric;
  v_name     text;
begin
  select * into v_doc from public.documents where id = p_id for update;
  if v_doc.id is null then raise exception 'المستند غير موجود'; end if;
  if v_doc.status <> 'draft' then raise exception 'المستند ليس مسودة'; end if;

  v_screen := public.doc_screen(v_doc.doc_type);
  if auth.uid() is not null and not (public.has_perm(v_screen,'add') or public.has_perm(v_screen,'edit')) then
    raise exception 'غير مصرح باعتماد المستند';
  end if;

  select full_name into v_name from public.profiles where id = auth.uid();

  for v_line in
    select l.*, i.name as item_name from public.document_lines l
      join public.items i on i.id = l.item_id
     where l.document_id = p_id
  loop
    v_delta := case
      when v_doc.doc_type = 'in'             and v_line.line_kind = 'normal' then  v_line.qty
      when v_doc.doc_type = 'in'             and v_line.line_kind = 'return' then -v_line.qty
      when v_doc.doc_type = 'ret_production' then  v_line.qty
      when v_doc.doc_type = 'adjust'         and v_line.line_kind = 'normal' then  v_line.qty
      when v_doc.doc_type = 'adjust'         and v_line.line_kind = 'return' then -v_line.qty
      else -v_line.qty
    end;

    if v_delta < 0 then
      select coalesce(sum(qty),0) into v_balance from public.stock_movements where item_id = v_line.item_id;
      if v_balance + v_delta < 0 then
        raise exception 'الرصيد غير كافٍ للصنف % (المتاح %)', v_line.item_name, v_balance;
      end if;
    end if;

    insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_id, user_name)
    values (p_id, v_line.item_id, v_delta, v_doc.doc_type, v_doc.doc_no, auth.uid(), v_name);
  end loop;

  update public.documents
     set status = 'approved', approved_by = auth.uid(), approved_by_name = v_name,
         approved_at = now(), updated_at = now()
   where id = p_id
  returning * into v_doc;

  insert into public.audit_log (user_id, user_name, action, entity, entity_id, details)
  values (auth.uid(), v_name, 'approve', 'document', p_id::text,
          jsonb_build_object('doc_no', v_doc.doc_no, 'doc_type', v_doc.doc_type, 'lines', public.doc_lines_json(p_id)));

  return v_doc;
end $$;

create or replace function public.cancel_document(p_id uuid, p_reason text default null) returns public.documents
language plpgsql security definer set search_path = public as $$
declare
  v_doc    public.documents;
  v_screen text;
  v_mov    record;
  v_name   text;
begin
  select * into v_doc from public.documents where id = p_id for update;
  if v_doc.id is null then raise exception 'المستند غير موجود'; end if;
  if v_doc.status = 'cancelled' then raise exception 'المستند ملغي بالفعل'; end if;

  v_screen := public.doc_screen(v_doc.doc_type);
  if auth.uid() is not null and not public.has_perm(v_screen,'cancel') then raise exception 'غير مصرح بإلغاء المستند'; end if;

  select full_name into v_name from public.profiles where id = auth.uid();

  if v_doc.status = 'approved' then
    for v_mov in select * from public.stock_movements where document_id = p_id and qty <> 0 loop
      insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_id, user_name)
      values (p_id, v_mov.item_id, -v_mov.qty, v_doc.doc_type, v_doc.doc_no, auth.uid(), v_name);
    end loop;
  end if;

  update public.documents
     set status = 'cancelled', cancelled_by = auth.uid(), cancelled_by_name = v_name,
         cancelled_at = now(), cancel_reason = p_reason, updated_at = now()
   where id = p_id
  returning * into v_doc;

  insert into public.audit_log (user_id, user_name, action, entity, entity_id, details)
  values (auth.uid(), v_name, 'cancel', 'document', p_id::text,
          jsonb_build_object('doc_no', v_doc.doc_no, 'doc_type', v_doc.doc_type, 'reason', p_reason));

  return v_doc;
end $$;

-- ============================ 8) إدارة المستخدمين ============================
create or replace function public.admin_create_user(
  p_username text, p_password text, p_full_name text,
  p_role text default 'viewer', p_phone text default null
) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as $$
declare
  v_id    uuid := gen_random_uuid();
  v_email text := lower(trim(p_username)) || '@prints.local';
  v_ident jsonb;
begin
  if auth.uid() is not null and not public.has_perm('users','add') then raise exception 'غير مصرح'; end if;
  if exists (select 1 from public.profiles where username = lower(trim(p_username))) then
    raise exception 'اسم الدخول مستخدم بالفعل';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
                          email_confirmed_at, created_at, updated_at,
                          confirmation_token, recovery_token, email_change,
                          email_change_token_new, email_change_token_current, reauthentication_token,
                          raw_app_meta_data, raw_user_meta_data)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
          v_email, crypt(p_password, gen_salt('bf')), now(), now(), now(),
          '', '', '', '', '', '',
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('full_name', p_full_name));

  v_ident := jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true);
  if exists (select 1 from information_schema.columns
              where table_schema = 'auth' and table_name = 'identities' and column_name = 'provider_id') then
    execute 'insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
             values (gen_random_uuid(), $1, $2, $3, ''email'', now(), now(), now())'
      using v_id, v_email, v_ident;
  else
    execute 'insert into auth.identities (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
             values (gen_random_uuid(), $1, $2, ''email'', now(), now(), now())'
      using v_id, v_ident;
  end if;

  insert into public.profiles (id, username, full_name, phone, role)
  values (v_id, lower(trim(p_username)), p_full_name, p_phone, p_role);

  perform public.apply_role_preset(v_id, p_role);

  insert into public.audit_log (user_id, user_name, action, entity, entity_id, details)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()),
          'create_user', 'profile', v_id::text, jsonb_build_object('username', p_username, 'role', p_role));

  return v_id;
end $$;

create or replace function public.admin_reset_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if auth.uid() is not null and not public.has_perm('users','edit') then raise exception 'غير مصرح'; end if;
  if p_user = auth.uid() then
    raise exception 'غيّر كلمة مرورك من صفحة الملف الشخصي';
  end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
   where id = p_user;

  insert into public.audit_log (user_id, user_name, action, entity, entity_id, details)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()),
          'reset_password', 'profile', p_user::text, '{}'::jsonb);
end $$;

create or replace function public.admin_revoke_sessions(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_perm('users','edit') then raise exception 'غير مصرح'; end if;
  update public.profiles set sessions_revoked_at = now() where id = p_user;
  insert into public.audit_log (user_id, user_name, action, entity, entity_id, details)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()),
          'revoke_sessions', 'profile', p_user::text, '{}'::jsonb);
end $$;

-- الأدوار الجاهزة: تملأ مصفوفة الصلاحيات ويمكن تعديلها بعدها
create or replace function public.apply_role_preset(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s text;
begin
  -- لا يمكن لأي مستخدم منح نفسه صلاحيات: لازم صلاحية تعديل المستخدمين
  if auth.uid() is not null and not public.has_perm('users','edit') then
    raise exception 'غير مصرح بتعديل الصلاحيات';
  end if;

  delete from public.user_permissions where user_id = p_user;

  foreach s in array array['dashboard','inventory','incoming','outgoing','returns','suppliers','reports','settings','users']
  loop
    insert into public.user_permissions (user_id, screen, can_view, can_add, can_edit, can_cancel, can_export)
    values (
      p_user, s,
      case
        when p_role = 'admin' then true
        when p_role = 'storekeeper' then true
        when p_role = 'assistant' then s in ('dashboard','inventory','incoming','outgoing')
        when p_role = 'viewer' then s not in ('settings','users')
        else false
      end,
      case
        when p_role = 'admin' then true
        when p_role = 'storekeeper' then s in ('inventory','incoming','outgoing','returns','suppliers')
        when p_role = 'assistant' then s in ('incoming','outgoing')
        else false
      end,
      case
        when p_role = 'admin' then true
        when p_role = 'storekeeper' then s in ('inventory','suppliers')
        when p_role = 'assistant' then s in ('incoming','outgoing')
        else false
      end,
      case
        when p_role = 'admin' then true
        when p_role = 'storekeeper' then s in ('incoming','outgoing','returns')
        else false
      end,
      case
        when p_role = 'admin' then true
        when p_role = 'storekeeper' then s in ('inventory','incoming','outgoing','returns','reports')
        when p_role = 'viewer' then false
        else false
      end
    );
  end loop;
end $$;

-- ============================ 9) الرصيد من الحركات ============================
create or replace view public.item_stock with (security_invoker = true) as
  select i.id as item_id,
         coalesce(sum(m.qty), 0) as qty,
         max(m.created_at) as last_movement_at
    from public.items i
    left join public.stock_movements m on m.item_id = i.id
   group by i.id;

-- ============================ 10) RLS ============================
alter table public.settings          enable row level security;
alter table public.profiles          enable row level security;
alter table public.user_permissions  enable row level security;
alter table public.categories        enable row level security;
alter table public.units             enable row level security;
alter table public.production_sections enable row level security;
alter table public.waste_reasons     enable row level security;
alter table public.return_reasons    enable row level security;
alter table public.suppliers         enable row level security;
alter table public.items             enable row level security;
alter table public.documents         enable row level security;
alter table public.document_lines    enable row level security;
alter table public.stock_movements   enable row level security;
alter table public.doc_counters      enable row level security;
alter table public.audit_log         enable row level security;

-- settings
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select to authenticated using (true);
drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for update to authenticated
  using (public.has_perm('settings','edit')) with check (public.has_perm('settings','edit'));

-- profiles: يقرأ نفسه دائمًا، والمدير/صلاحية المستخدمين تقرأ الجميع
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_perm('users','view'));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (public.has_perm('users','edit')) with check (public.has_perm('users','edit'));

-- user_permissions
drop policy if exists perms_read on public.user_permissions;
create policy perms_read on public.user_permissions for select to authenticated
  using (user_id = auth.uid() or public.has_perm('users','view'));
drop policy if exists perms_write on public.user_permissions;
create policy perms_write on public.user_permissions for all to authenticated
  using (public.has_perm('users','edit')) with check (public.has_perm('users','edit'));

-- القوائم المرجعية: قراءة للجميع، كتابة لمن يملك إعدادات
do $$
declare t text;
begin
  foreach t in array array['categories','units','production_sections','waste_reasons','return_reasons'] loop
    execute format('drop policy if exists %I_read on public.%I', t, t);
    execute format('create policy %I_read on public.%I for select to authenticated using (true)', t, t);
    execute format('drop policy if exists %I_write on public.%I', t, t);
    execute format('create policy %I_write on public.%I for all to authenticated using (public.has_perm(''settings'',''edit'')) with check (public.has_perm(''settings'',''edit''))', t, t);
  end loop;
end $$;

-- suppliers
drop policy if exists suppliers_read on public.suppliers;
create policy suppliers_read on public.suppliers for select to authenticated
  using (public.has_perm('suppliers','view') or public.has_perm('incoming','add') or public.has_perm('incoming','view'));
drop policy if exists suppliers_insert on public.suppliers;
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (public.has_perm('suppliers','add') or public.has_perm('incoming','add'));
drop policy if exists suppliers_update on public.suppliers;
create policy suppliers_update on public.suppliers for update to authenticated
  using (public.has_perm('suppliers','edit')) with check (public.has_perm('suppliers','edit'));

-- items
drop policy if exists items_read on public.items;
create policy items_read on public.items for select to authenticated using (true);
drop policy if exists items_insert on public.items;
create policy items_insert on public.items for insert to authenticated
  with check (public.has_perm('inventory','add'));
drop policy if exists items_update on public.items;
create policy items_update on public.items for update to authenticated
  using (public.has_perm('inventory','edit')) with check (public.has_perm('inventory','edit'));

-- documents
drop policy if exists documents_read on public.documents;
create policy documents_read on public.documents for select to authenticated
  using (public.has_perm(public.doc_screen(doc_type),'view'));
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated
  with check (public.has_perm(public.doc_screen(doc_type),'add'));
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents for update to authenticated
  using (public.has_perm(public.doc_screen(doc_type),'edit') or public.has_perm(public.doc_screen(doc_type),'cancel'))
  with check (public.has_perm(public.doc_screen(doc_type),'edit') or public.has_perm(public.doc_screen(doc_type),'cancel'));

-- document_lines
drop policy if exists lines_read on public.document_lines;
create policy lines_read on public.document_lines for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id
                 and public.has_perm(public.doc_screen(d.doc_type),'view')));
drop policy if exists lines_write on public.document_lines;
create policy lines_write on public.document_lines for all to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id
                 and (public.has_perm(public.doc_screen(d.doc_type),'add')
                      or public.has_perm(public.doc_screen(d.doc_type),'edit'))))
  with check (exists (select 1 from public.documents d where d.id = document_id
                 and (public.has_perm(public.doc_screen(d.doc_type),'add')
                      or public.has_perm(public.doc_screen(d.doc_type),'edit'))));

-- stock_movements: قراءة للجميع، الكتابة فقط من الدوال
drop policy if exists movements_read on public.stock_movements;
create policy movements_read on public.stock_movements for select to authenticated using (true);

-- doc_counters: لا وصول مباشر
drop policy if exists counters_none on public.doc_counters;
create policy counters_none on public.doc_counters for select to authenticated using (false);

-- audit_log
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (public.has_perm('users','view') or public.has_perm('reports','view'));
drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log for insert to authenticated
  with check (user_id = auth.uid());

-- ============================ 11) تخزين اللوجو ============================
insert into storage.buckets (id, name, public)
values ('branding', 'branding', true)
on conflict (id) do nothing;

drop policy if exists branding_read on storage.objects;
create policy branding_read on storage.objects for select using (bucket_id = 'branding');
drop policy if exists branding_write on storage.objects;
create policy branding_write on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.has_perm('settings','edit'));
drop policy if exists branding_update on storage.objects;
create policy branding_update on storage.objects for update to authenticated
  using (bucket_id = 'branding' and public.has_perm('settings','edit'));

-- ============================ 12) الصف الافتراضي للإعدادات ============================
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- ============================ 13) صلاحيات التنفيذ ============================
grant execute on function public.has_perm(text,text) to authenticated;
grant execute on function public.next_doc_no(text) to authenticated;
grant execute on function public.approve_document(uuid) to authenticated;
grant execute on function public.cancel_document(uuid,text) to authenticated;
grant execute on function public.admin_create_user(text,text,text,text,text) to authenticated;
grant execute on function public.admin_reset_password(uuid,text) to authenticated;
grant execute on function public.admin_revoke_sessions(uuid) to authenticated;
revoke all on function public.apply_role_preset(uuid,text) from public, anon, authenticated;

-- ============================ 14) الدخول باسم المستخدم ============================
-- يحوّل اسم الدخول (أو الاسم الكامل) إلى الإيميل الداخلي المستخدم في Supabase Auth
create or replace function public.login_email(p_identifier text) returns text
language sql stable security definer set search_path = public as $$
  select case when p.username is not null then p.username || '@prints.local' else null end
    from public.profiles p
   where p.is_active
     and (lower(p.username) = lower(trim(p_identifier)) or p.full_name = trim(p_identifier))
   limit 1;
$$;
grant execute on function public.login_email(text) to anon, authenticated;
