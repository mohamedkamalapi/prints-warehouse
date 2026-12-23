-- =====================================================================
-- «تعديل على الفاتورة» — بيطبّق فرق الرصيد بس، بنفس رقم المستند
--   • ممنوع على المستند الملغي
--   • ممنوع على مستند عليه مرتجع معتمد
--   • بيرفض لو الفرق هينزّل رصيد أي صنف تحت الصفر
--   • بيسجّل «معدّل» + سطر في السجل (قبل → بعد، مين، إمتى)
-- =====================================================================
alter table public.documents add column if not exists edited_at  timestamptz;
alter table public.documents add column if not exists edit_count int not null default 0;

create or replace function public.edit_document(p_id uuid, p_lines jsonb) returns public.documents
language plpgsql security definer set search_path = public as $$
declare
  v_doc     public.documents;
  v_screen  text;
  v_name    text;
  v_before  jsonb;
  v_after   jsonb;
  v_item    record;
  v_old     numeric;
  v_new     numeric;
  v_delta   numeric;
  v_move    numeric;
  v_balance numeric;
  v_sign    int;
begin
  select * into v_doc from public.documents where id = p_id for update;
  if v_doc.id is null then raise exception 'المستند غير موجود'; end if;
  if v_doc.status = 'cancelled' then raise exception 'المستند ملغي — مش ممكن يتعدل'; end if;

  if exists (
    select 1 from public.documents r
     where r.original_doc_no = v_doc.doc_no
       and r.doc_type in ('ret_supplier','ret_production')
       and r.status = 'approved'
  ) then
    raise exception 'على المستند مرتجع معتمد — لازم يتلغي المرتجع الأول';
  end if;

  v_screen := public.doc_screen(v_doc.doc_type);
  if auth.uid() is not null and not public.has_perm(v_screen,'edit') then
    raise exception 'غير مصرح بتعديل المستند';
  end if;

  select full_name into v_name from public.profiles where id = auth.uid();
  v_before := public.doc_lines_json(p_id);

  -- اتجاه الحركة على الرصيد (نفس منطق الاعتماد)
  v_sign := case when v_doc.doc_type = 'in' or v_doc.doc_type = 'ret_production' or v_doc.doc_type = 'adjust' then 1 else -1 end;

  for v_item in
    select item_id,
           sum(case when line_kind = 'return' then -qty else qty end) as old_qty
      from public.document_lines where document_id = p_id group by item_id
  loop
    v_old := coalesce(v_item.old_qty, 0);
    select coalesce(sum(case when (l->>'line_kind') = 'return' then -(l->>'qty')::numeric else (l->>'qty')::numeric end), 0)
      into v_new
      from jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) l
     where (l->>'item_id') = v_item.item_id::text;

    if v_new <> v_old then
      v_delta := v_new - v_old;
      v_move  := v_delta * v_sign;
      if v_move < 0 then
        select coalesce(sum(qty),0) into v_balance from public.stock_movements where item_id = v_item.item_id;
        if v_balance + v_move < 0 then
          raise exception 'الرصيد غير كافٍ لتعديل الصنف (المتاح %)', v_balance;
        end if;
      end if;
      if v_new = 0 then
        delete from public.document_lines where document_id = p_id and item_id = v_item.item_id;
      else
        update public.document_lines set qty = abs(v_new)
         where document_id = p_id and item_id = v_item.item_id;
      end if;
      insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_id, user_name)
      values (p_id, v_item.item_id, v_move, v_doc.doc_type, v_doc.doc_no, auth.uid(), v_name);
    end if;
  end loop;

  -- أصناف جديدة اتضافت في التعديل
  for v_item in
    select (l->>'item_id')::uuid as item_id,
           sum(case when (l->>'line_kind') = 'return' then -(l->>'qty')::numeric else (l->>'qty')::numeric end) as new_qty
      from jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) l
     where not exists (select 1 from public.document_lines dl where dl.document_id = p_id and dl.item_id = (l->>'item_id')::uuid)
     group by 1
  loop
    v_new := v_item.new_qty;
    if v_new <> 0 then
      v_move := v_new * v_sign;
      if v_move < 0 then
        select coalesce(sum(qty),0) into v_balance from public.stock_movements where item_id = v_item.item_id;
        if v_balance + v_move < 0 then
          raise exception 'الرصيد غير كافٍ للصنف الجديد (المتاح %)', v_balance;
        end if;
      end if;
      insert into public.document_lines (document_id, item_id, qty, line_kind, position)
      values (p_id, v_item.item_id, abs(v_new), 'normal',
              coalesce((select max(position)+1 from public.document_lines where document_id = p_id), 0));
      insert into public.stock_movements (document_id, item_id, qty, movement_type, doc_no, user_id, user_name)
      values (p_id, v_item.item_id, v_move, v_doc.doc_type, v_doc.doc_no, auth.uid(), v_name);
    end if;
  end loop;

  update public.documents
     set edited_at = now(), edit_count = edit_count + 1, updated_at = now()
   where id = p_id
  returning * into v_doc;

  v_after := public.doc_lines_json(p_id);
  insert into public.audit_log (user_id, user_name, action, entity, entity_id, details)
  values (auth.uid(), v_name, 'edit', 'document', p_id::text,
          jsonb_build_object('doc_no', v_doc.doc_no, 'doc_type', v_doc.doc_type,
                             'before', v_before, 'after', v_after, 'edit_count', v_doc.edit_count));

  return v_doc;
end $$;

grant execute on function public.edit_document(uuid, jsonb) to authenticated;
