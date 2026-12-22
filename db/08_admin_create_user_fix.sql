-- إصلاح إضافة المستخدمين من داخل التطبيق على Supabase:
--  1) pgcrypto في schema extensions
--  2) GoTrue بيرفض الصف لو أعمدة التوكنات NULL — لازم '' (نص فاضي)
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

-- تنظيف أي صفوف قديمة اتعملت بالطريقة القديمة
update auth.users
   set confirmation_token = coalesce(confirmation_token, ''),
       recovery_token = coalesce(recovery_token, ''),
       email_change = coalesce(email_change, ''),
       email_change_token_new = coalesce(email_change_token_new, ''),
       email_change_token_current = coalesce(email_change_token_current, ''),
       reauthentication_token = coalesce(reauthentication_token, '')
 where confirmation_token is null or recovery_token is null or email_change is null
    or email_change_token_new is null or email_change_token_current is null
    or reauthentication_token is null;
