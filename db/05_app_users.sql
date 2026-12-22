-- =====================================================================
-- مستخدمو التطبيق — شغّله بعد ما تعمل الحسابات الأربعة من Authentication → Users
-- الإيميلات: marwan@prints.local / amin@prints.local / mosaed@prints.local / viewer@prints.local
-- الباسورد المؤقت للكل: 123456 (يتغير من شاشة المستخدمين بعد أول دخول)
-- =====================================================================

insert into public.profiles (id, username, full_name, phone, role, is_active)
select u.id, v.username, v.full_name, v.phone, v.role, true
from auth.users u
join (values
  ('marwan@prints.local', 'marwan', 'مروان',           null::text,        'admin'),
  ('amin@prints.local',   'amin',   'أمين المخزن',     '01000000001',     'storekeeper'),
  ('mosaed@prints.local', 'mosaed', 'مساعد مروان',     '01000000002',     'assistant'),
  ('viewer@prints.local', 'viewer', 'مشاهدة',          '01000000003',     'viewer')
) as v(email, username, full_name, phone, role)
  on lower(u.email) = v.email
on conflict (username) do nothing;

-- تأكيد النتيجة
select p.username, p.full_name, p.role from public.profiles p order by p.username;
