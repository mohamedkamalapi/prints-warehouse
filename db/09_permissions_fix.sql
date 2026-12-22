-- إصلاحات صلاحيات: تعبئة صلاحيات المستخدمين + منع غير المصرح من الترقيم
-- شغّله بعد 05_app_users.sql (أو أي مرة المستخدمين اتضافوا فيها من SQL)

-- 1) الترقيم: لازم صلاحية إضافة على شاشة نوع المستند
create or replace function public.next_doc_no(p_type text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_start  int;
  v_prefix text;
  v_no     int;
begin
  if auth.uid() is not null and not public.has_perm(public.doc_screen(p_type), 'add') then
    raise exception 'غير مصرح بإنشاء مستند جديد';
  end if;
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

-- 2) تعبئة صلاحيات أي مستخدم لسه من غير صفوف صلاحيات
do $$
declare r record;
begin
  for r in select p.id, p.role from public.profiles p
            where not exists (select 1 from public.user_permissions up where up.user_id = p.id)
  loop
    perform public.apply_role_preset(r.id, r.role);
  end loop;
end $$;

-- 3) أي مستخدم جديد (أو تغيير دور) ياخد صلاحيات الدور تلقائيًا
create or replace function public.tg_profile_perms() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.user_permissions where user_id = new.id) then
    perform public.apply_role_preset(new.id, new.role);
  end if;
  return new;
end $$;

drop trigger if exists profiles_perms_after_insert on public.profiles;
create trigger profiles_perms_after_insert after insert on public.profiles
for each row execute function public.tg_profile_perms();

create or replace function public.tg_profile_role_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    perform public.apply_role_preset(new.id, new.role);
  end if;
  return new;
end $$;

drop trigger if exists profiles_role_change on public.profiles;
create trigger profiles_role_change after update of role on public.profiles
for each row execute function public.tg_profile_role_change();

-- 4) تأكيد
select p.username, p.role, count(up.screen) as screens
  from public.profiles p left join public.user_permissions up on up.user_id = p.id
 group by p.username, p.role order by p.username;
