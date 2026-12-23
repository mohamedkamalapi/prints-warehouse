// التحديث اللحظي بين الأجهزة: أي حفظ من جهاز تاني يمسح الكاش على طول
// ويبلّغ الشاشات تعيد تحميل بياناتها، بدل ما تستنى دقيقتين.
import { supabase } from './supabase'
import { clearCache } from './cache'

const TABLES = [
  'items', 'categories', 'units', 'suppliers', 'documents',
  'document_lines', 'stock_movements', 'settings', 'user_permissions',
]

let started = false
/* eslint-disable @typescript-eslint/no-explicit-any */
let chan: any = null
let timer: ReturnType<typeof setTimeout> | null = null

export function startRealtime() {
  if (started) return
  started = true
  try {
    chan = supabase.channel('prints-live')
    for (const table of TABLES) {
      chan.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        // تجميع التغييرات المتتابعة في تحديث واحد بدل ما نرسم الشاشة عشرين مرة
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          timer = null
          clearCache()
          window.dispatchEvent(new Event('app:remote-change'))
          window.dispatchEvent(new Event('app:refresh'))
        }, 700)
      })
    }
    chan.subscribe()
  } catch {
    started = false
  }
}

export function stopRealtime() {
  try { chan?.unsubscribe?.() } catch { /* ignore */ }
  chan = null
  started = false
}
