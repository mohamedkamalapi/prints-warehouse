-- تعديل رصيد صنف يدويًا + حذف صنف نهائيًا (مع تسجيل في سجل النشاط)

create or replace function public.set_item_qty(p_id uuid, p_qty numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_cur   numeric;
  v_delta numeric;
  v_no    text;
  v_doc   uuid;
  v_item  public.items;
  v_name  text;
begin
  if auth.uid() is not null and not public.has_perm('inventory','edit') then
    raise exception 'غير مصرح بتعديل الرصيد';
  end if;
  select * into v_item from public.items where id = p_id;
  if v_item.id is null then raise exception 'الصنف غير موجود'; end if;

  select coalesce(sum(qty),0) into v_cur from public.stock_movements where item_id = p_id;
  v_delta := coalesce(p_qty,0) - v_cur;
  if v_delta = 0 then return v_cur; end if;

  select full_name into v_name from public.profiles where id = auth.uid();
  v_no := public.next_doc_no('adjust');

  insert into public.documents (doc_type, doc_no, doc_date, status, reason, notes,
                                created_by, created_by_name, approved_by, approved_by_name, approved_at)
  values ('adjust', v_no, current_date, 'approved', 'تعديل رصيد يدوي', 'تعديل رصيد من شاشة المخزون',
          auth.uid(), v_name, auth.uid(), v_name, now())
  returning id into v_doc;

  insert into public.document_lines (document_id, item_id, qty, line_kind, counted_qty, position)
  values (v_doc, p_id, abs(v_delta), case when v_delta > 0 then 'normal' else 'return' end, p_qty, 0);

  insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_id, user_name)
  values (v_doc, p_id, v_delta, 'adjust', v_no, auth.uid(), v_name);

  insert into public.audit_log (user_id, user_name, action, entity, entity_id, details, device)
  values (auth.uid(), v_name, 'set_qty', 'item', p_id::text,
          jsonb_build_object('code', v_item.code, 'name', v_item.name, 'from', v_cur, 'to', p_qty, 'doc_no', v_no), 'web');

  return p_qty;
end $$;

create or replace function public.delete_item(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_item public.items;
  v_qty  numeric;
  v_role text;
  v_name text;
begin
  select role, full_name into v_role, v_name
    from public.profiles where id = auth.uid() and is_active;
  if v_role is distinct from 'admin' then raise exception 'الحذف للمدير فقط'; end if;

  select * into v_item from public.items where id = p_id;
  if v_item.id is null then raise exception 'الصنف غير موجود'; end if;
  select coalesce(sum(qty),0) into v_qty from public.stock_movements where item_id = p_id;

  insert into public.audit_log (user_id, user_name, action, entity, entity_id, details, device)
  values (auth.uid(), v_name, 'delete_item', 'item', p_id::text,
          jsonb_build_object('code', v_item.code, 'name', v_item.name, 'barcode', v_item.barcode,
                             'last_qty', v_qty), 'web');

  delete from public.document_lines where item_id = p_id;
  delete from public.stock_movements where item_id = p_id;
  delete from public.items where id = p_id;
end $$;

grant execute on function public.set_item_qty(uuid, numeric) to authenticated;
grant execute on function public.delete_item(uuid) to authenticated;
