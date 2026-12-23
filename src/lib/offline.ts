// العمل بدون نت: الحركات بتتسجل على الجهاز وتترفع كلها أول ما الاتصال يرجع.
import { supabase } from './supabase'
import { clearCache } from './cache'

export type QueuedLine = { item_id: string; qty: number; line_kind: string; counted_qty: number | null; position: number }
export type QueuedDoc = {
  id: string
  type: string
  docDate: string
  supplierId: string | null
  sectionId: string | null
  workOrder: string | null
  receiver: string | null
  originalDoc: string | null
  reason: string | null
  notes: string | null
  createdBy: string | null
  createdByName: string | null
  approve: boolean
  lines: QueuedLine[]
  at: number
}

const KEY = 'prints_offline_queue'
const EVT = 'prints:queue'

function read(): QueuedDoc[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') as QueuedDoc[] } catch { return [] }
}
function write(q: QueuedDoc[]) {
  localStorage.setItem(KEY, JSON.stringify(q))
  window.dispatchEvent(new Event(EVT))
}

export function pendingCount() { return read().length }
export function isOffline() { return typeof navigator !== 'undefined' && navigator.onLine === false }
export function onQueueChange(cb: () => void) {
  window.addEventListener(EVT, cb)
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener(EVT, cb)
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

export function enqueueDoc(d: Omit<QueuedDoc, 'id' | 'at'>): QueuedDoc {
  const item: QueuedDoc = { ...d, id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, at: Date.now() }
  write([...read(), item])
  return item
}

let flushing = false
export async function flushQueue(): Promise<{ done: number; failed: number }> {
  if (flushing || isOffline()) return { done: 0, failed: 0 }
  flushing = true
  let done = 0, failed = 0
  try {
    for (const q of read()) {
      try {
        const { data: no, error: e1 } = await supabase.rpc('next_doc_no', { p_type: q.type })
        if (e1) throw e1
        const { data: doc, error: e2 } = await supabase.from('documents').insert({
          doc_type: q.type, doc_no: no as string, doc_date: q.docDate, status: 'draft',
          supplier_id: q.supplierId, section_id: q.sectionId, work_order: q.workOrder,
          receiver: q.receiver, original_doc_no: q.originalDoc, reason: q.reason, notes: q.notes,
          created_by: q.createdBy, created_by_name: q.createdByName,
        }).select().single()
        if (e2) throw e2
        const docId = (doc as { id: string }).id
        const { error: e3 } = await supabase.from('document_lines').insert(
          q.lines.map((l, idx) => ({ document_id: docId, item_id: l.item_id, qty: l.qty, line_kind: l.line_kind, counted_qty: l.counted_qty, position: idx })),
        )
        if (e3) throw e3
        if (q.approve) {
          const { error: e4 } = await supabase.rpc('approve_document', { p_id: docId })
          if (e4) throw e4
        }
        write(read().filter((x) => x.id !== q.id))
        done++
      } catch {
        failed++ // نسيبه في الطابور لحد المحاولة الجاية
        break
      }
    }
  } finally {
    flushing = false
  }
  if (done) { clearCache(); window.dispatchEvent(new Event('app:refresh')) }
  return { done, failed }
}

/** خطأ شبكة؟ (مش خطأ صلاحيات ولا بيانات) */
export function isNetworkError(e: unknown): boolean {
  const m = (e as { message?: string })?.message || ''
  return isOffline() || /Failed to fetch|NetworkError|Load failed|timeout|ERR_NETWORK/i.test(m)
}
