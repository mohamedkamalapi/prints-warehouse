import { supabase } from './supabase'
import { cached } from './cache'

// تحميل بيانات المخزن مرة واحدة بعد الدخول — بعدها التنقّل بيبقى من الكاش فورًا
export const TTL = { live: 120000, ref: 300000 }

export function prefetchAll() {
  const jobs: Promise<unknown>[] = [
    cached('items', TTL.live, async () => (await supabase.from('items').select('*, categories(name), units(name)').order('code')).data),
    cached('stock', TTL.live, async () => (await supabase.from('item_stock').select('*')).data),
    cached('cats', TTL.ref, async () => (await supabase.from('categories').select('*').order('sort_order')).data),
    cached('units', TTL.ref, async () => (await supabase.from('units').select('*').eq('is_active', true)).data),
    cached('suppliers', TTL.ref, async () => (await supabase.from('suppliers').select('*').order('name')).data),
    cached('movs', TTL.live, async () => (await supabase.from('stock_movements').select('*, items(code,name)').order('created_at', { ascending: false }).limit(300)).data),
    cached('docs', TTL.live, async () => (await supabase.from('documents').select('*, suppliers(name), production_sections(name), document_lines(*, items(code,name,units(name)))').order('doc_date', { ascending: false }).order('created_at', { ascending: false }).limit(300)).data),
  ]
  return Promise.allSettled(jobs)
}
