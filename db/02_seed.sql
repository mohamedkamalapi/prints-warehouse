-- =====================================================================
-- بيانات تجريبية – نظام مخزن المطبوعات – جلاسبي فارما
-- شغّله بعد 01_schema.sql
-- =====================================================================

insert into public.categories (name, sort_order) values
  ('علب داخلية',1),('علب خارجية',2),('كراتين',3),('بكر فولوباك',4),
  ('علب صفيح',5),('علب كرتون (هدايا)',6),('علب شوكولاتة',7),('أخرى',8)
on conflict (name) do nothing;

insert into public.units (name) values ('قطعة'),('كرتونة'),('بكرة'),('رول')
on conflict (name) do nothing;

insert into public.production_sections (name) values
  ('خط التغليف 1'),('خط التغليف 2'),('خط الشوكولاتة'),('قسم التعبئة')
on conflict (name) do nothing;

insert into public.waste_reasons (name) values
  ('تالف'),('طباعة خاطئة'),('عيب تصنيع'),('تلوث'),('أخرى')
on conflict (name) do nothing;

insert into public.return_reasons (name) values
  ('مرتجع جودة'),('مرتجع زيادة طلب'),('مرتجع خطأ في الطلب'),('أخرى')
on conflict (name) do nothing;

insert into public.suppliers (name, phone, notes) values
  ('مطابع النور', '01001234567', 'علب داخلية وخارجية'),
  ('شركة الأمل للكرتون', '01007654321', 'كراتين شحن'),
  ('مطابع الدلتا', '01112223344', 'بكر فولوباك'),
  ('المصرية للصفيح', '01223334455', 'علب صفيح'),
  ('جرافيك برنت', '01555667788', 'علب هدايا'),
  ('مطابع السلام', '01099887766', 'علب شوكولاتة')
on conflict do nothing;

with c as (select id, name from public.categories), u as (select id, name from public.units)
insert into public.items (code, name, category_id, unit_id, min_qty)
select v.code, v.name, (select id from c where c.name = v.cat), (select id from u where u.name = v.unit), v.min
from (values
  ('P-1001','علبة داخلية 50 جم','علب داخلية','قطعة',5000),
  ('P-1002','علبة داخلية 100 جم','علب داخلية','قطعة',4000),
  ('P-1003','علبة داخلية 250 جم','علب داخلية','قطعة',3000),
  ('P-1004','علبة داخلية 500 جم','علب داخلية','قطعة',2000),
  ('P-1005','علبة خارجية شوكولاتة صغيرة','علب خارجية','قطعة',2500),
  ('P-1006','علبة خارجية شوكولاتة وسط','علب خارجية','قطعة',2500),
  ('P-1007','علبة خارجية شوكولاتة كبيرة','علب خارجية','قطعة',1500),
  ('P-1008','علبة خارجية مكسرات','علب خارجية','قطعة',1200),
  ('P-1009','كرتونة شحن صغيرة','كراتين','كرتونة',800),
  ('P-1010','كرتونة شحن وسط','كراتين','كرتونة',800),
  ('P-1011','كرتونة شحن كبيرة','كراتين','كرتونة',600),
  ('P-1012','كرتونة تغليف مطبوعة','كراتين','كرتونة',500),
  ('P-1013','بكرة فولوباك 20 ميكرون','بكر فولوباك','بكرة',120),
  ('P-1014','بكرة فولوباك 25 ميكرون','بكر فولوباك','بكرة',120),
  ('P-1015','رول فولوباك مطبوع','بكر فولوباك','رول',80),
  ('P-1016','علبة صفيح 100 جم','علب صفيح','قطعة',1000),
  ('P-1017','علبة صفيح 200 جم','علب صفيح','قطعة',900),
  ('P-1018','علبة صفيح 500 جم','علب صفيح','قطعة',700),
  ('P-1019','علبة هدية كرتون فاخرة','علب كرتون (هدايا)','قطعة',400),
  ('P-1020','علبة هدية كرتون متوسطة','علب كرتون (هدايا)','قطعة',400),
  ('P-1021','علبة شوكولاتة 150 جم','علب شوكولاتة','قطعة',1500),
  ('P-1022','علبة شوكولاتة 90 جم','علب شوكولاتة','قطعة',1500),
  ('P-1023','علبة شوكولاتة مشكلة','علب شوكولاتة','قطعة',1000),
  ('P-1024','استيكر أختام لوجو','أخرى','قطعة',3000)
) as v(code,name,cat,unit,min)
on conflict (code) do nothing;

do $$
declare
  v_marwan uuid;
begin
  if not exists (select 1 from public.profiles where username = 'marwan') then
    v_marwan := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at,
                            raw_app_meta_data, raw_user_meta_data)
    values ('00000000-0000-0000-0000-000000000000', v_marwan, 'authenticated','authenticated',
            'marwan@prints.local', crypt('123456', gen_salt('bf')), now(), now(), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"مروان"}'::jsonb);

    if exists (select 1 from information_schema.columns
                where table_schema='auth' and table_name='identities' and column_name='provider_id') then
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), v_marwan, 'marwan@prints.local',
              jsonb_build_object('sub', v_marwan::text, 'email','marwan@prints.local','email_verified', true),
              'email', now(), now(), now());
    else
      insert into auth.identities (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), v_marwan,
              jsonb_build_object('sub', v_marwan::text, 'email','marwan@prints.local','email_verified', true),
              'email', now(), now(), now());
    end if;

    insert into public.profiles (id, username, full_name, role)
    values (v_marwan, 'marwan', 'مروان', 'admin');
  end if;

  if not exists (select 1 from public.profiles where username = 'amin') then
    perform public.admin_create_user('amin', '123456', 'أمين المخزن', 'storekeeper', '01000000001');
  end if;
  if not exists (select 1 from public.profiles where username = 'mosaed') then
    perform public.admin_create_user('mosaed', '123456', 'مساعد مروان', 'assistant', '01000000002');
  end if;
  if not exists (select 1 from public.profiles where username = 'viewer') then
    perform public.admin_create_user('viewer', '123456', 'مشاهدة', 'viewer', '01000000003');
  end if;
end $$;

do $$
declare
  v_sup    uuid[];
  v_items  uuid[];
  v_sec    uuid[];
  v_reason text[];
  v_doc    uuid;
  v_no     text;
  d        date;
  i        int;
  j        int;
  it       uuid;
  q        numeric;
begin
  select array_agg(id order by name) into v_sup    from public.suppliers;
  select array_agg(id order by code) into v_items  from public.items;
  select array_agg(id order by name) into v_sec    from public.production_sections;
  select array_agg(name order by name) into v_reason from public.waste_reasons;

  for i in 1 .. array_length(v_items,1) loop
    v_no := public.next_doc_no('in');
    insert into public.documents (doc_type, doc_no, doc_date, status, supplier_id, created_by_name, approved_by_name, approved_at)
    values ('in', v_no, current_date - 95, 'approved',
            v_sup[1 + (i % array_length(v_sup,1))], 'مروان', 'مروان', (current_date - 95) + time '09:00')
    returning id into v_doc;

    q := 2000 + (i * 350);
    insert into public.document_lines (document_id, item_id, qty, position)
    values (v_doc, v_items[i], q, 0);

    insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_name, created_at)
    values (v_doc, v_items[i], q, 'in', v_no, 'مروان', (current_date - 95) + time '09:00');
  end loop;

  for d in select generate_series(current_date - 90, current_date - 1, '1 day') loop
    if extract(dow from d) = 5 then continue; end if;

    if (extract(doy from d)::int % 2) = 0 then
      v_no := public.next_doc_no('in');
      insert into public.documents (doc_type, doc_no, doc_date, status, supplier_id, created_by_name, approved_by_name, approved_at)
      values ('in', v_no, d, 'approved',
              v_sup[1 + floor(random()*array_length(v_sup,1))::int], 'أمين المخزن', 'مروان', d + time '10:30')
      returning id into v_doc;
      for j in 1..3 loop
        it := v_items[1 + floor(random()*array_length(v_items,1))::int];
        q  := (1 + floor(random()*9)::int) * 100;
        insert into public.document_lines (document_id, item_id, qty, position) values (v_doc, it, q, j);
        insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_name, created_at)
        values (v_doc, it, q, 'in', v_no, 'أمين المخزن', d + time '10:30');
      end loop;
    end if;

    if (extract(doy from d)::int % 3) <> 0 then
      v_no := public.next_doc_no('out');
      insert into public.documents (doc_type, doc_no, doc_date, status, section_id, work_order, receiver,
                                    created_by_name, approved_by_name, approved_at)
      values ('out', v_no, d, 'approved',
              v_sec[1 + floor(random()*array_length(v_sec,1))::int],
              'WO-' || to_char(d,'YYMMDD') || '-' || (1 + floor(random()*3)::int),
              'مشرف الإنتاج', 'أمين المخزن', 'مروان', d + time '13:15')
      returning id into v_doc;
      for j in 1..2 loop
        it := v_items[1 + floor(random()*array_length(v_items,1))::int];
        q  := (1 + floor(random()*5)::int) * 50;
        insert into public.document_lines (document_id, item_id, qty, position) values (v_doc, it, q, j);
        insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_name, created_at)
        values (v_doc, it, -q, 'out', v_no, 'أمين المخزن', d + time '13:15');
      end loop;
    end if;

    if extract(dow from d) = 1 then
      v_no := public.next_doc_no('waste');
      insert into public.documents (doc_type, doc_no, doc_date, status, reason, created_by_name, approved_by_name, approved_at)
      values ('waste', v_no, d, 'approved',
              v_reason[1 + floor(random()*array_length(v_reason,1))::int],
              'أمين المخزن', 'مروان', d + time '15:00')
      returning id into v_doc;
      it := v_items[1 + floor(random()*array_length(v_items,1))::int];
      q  := (1 + floor(random()*4)::int) * 25;
      insert into public.document_lines (document_id, item_id, qty, position) values (v_doc, it, q, 0);
      insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_name, created_at)
      values (v_doc, it, -q, 'waste', v_no, 'أمين المخزن', d + time '15:00');
    end if;
  end loop;

  v_no := public.next_doc_no('in');
  insert into public.documents (doc_type, doc_no, doc_date, status, supplier_id, created_by_name, notes)
  values ('in', v_no, current_date, 'draft', v_sup[1], 'أمين المخزن', 'مسودة لم تُعتمد بعد')
  returning id into v_doc;
  insert into public.document_lines (document_id, item_id, qty, position)
  values (v_doc, v_items[1], 100, 0);

  v_no := public.next_doc_no('out');
  insert into public.documents (doc_type, doc_no, doc_date, status, section_id, created_by_name,
                                cancelled_by_name, cancelled_at, cancel_reason)
  values ('out', v_no, current_date - 2, 'cancelled', v_sec[1], 'أمين المخزن',
          'مروان', (current_date - 2) + time '16:00', 'خطأ في الكمية')
  returning id into v_doc;
  insert into public.document_lines (document_id, item_id, qty, position)
  values (v_doc, v_items[2], 40, 0);

  insert into public.audit_log (user_name, action, entity, details)
  values ('مروان', 'seed', 'system', '{"note":"بيانات تجريبية"}'::jsonb);
end $$;
