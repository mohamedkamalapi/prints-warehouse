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

export function startRealtime() {
  if (started) return
  started = true
  try {
    chan = supabase.channel('prints-live')
    for (const table of TABLES) {
      chan.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        clearCache()
        window.dispatchEvent(new Event('app:remote-change'))
        window.dispatchEvent(new Event('app:refresh'))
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
