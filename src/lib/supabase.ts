import { createClient } from '@supabase/supabase-js'
import { localClient } from './local/client'

const url = (import.meta.env.VITE_SUPABASE_URL as string) || ''
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || ''

export const hasSupabaseConfig = Boolean(url && anon && !url.includes('YOUR-PROJECT'))

/**
 * إذا كانت مفاتيح Supabase موجودة في .env يعمل النظام على السحابة (Postgres + RLS).
 * وإن لم تكن موجودة يعمل على طبقة بيانات محلية على نفس الجهاز بنفس الجداول والمنطق.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export const supabase: any = hasSupabaseConfig
  ? createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
  : localClient

export const localDb = localClient
