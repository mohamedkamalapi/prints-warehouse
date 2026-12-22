-- إصلاح: الدالة كانت بتدور على crypt/gen_salt ومش لاقياها لأن pgcrypto في schema extensions
alter function public.admin_create_user(text, text, text, text, text)
  set search_path = public, auth, extensions;
