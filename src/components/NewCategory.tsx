import { useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { clearCache } from '../lib/cache'
import type { Category } from '../lib/types'

/* إضافة تصنيف جديد من جوّه شاشة الصنف — من غير ما يسيب الشاشة */
export function NewCategoryButton({ cats, onAdded, onError }: {
  cats: Category[]
  onAdded: (c: Category) => void
  onError?: (m: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async () => {
    const n = name.trim()
    if (!n) return
    setBusy(true)
    const { data, error } = await supabase.from('categories').insert({ name: n, sort_order: cats.length + 1 }).select().single()
    if (error) {
      // الاسم موجود قبل كده؟ نختاره بدل ما نعمل نسخة تانية
      const { data: ex } = await supabase.from('categories').select('*').ilike('name', n).limit(1)
      setBusy(false)
      if (ex && ex.length) { onAdded(ex[0] as Category); setOpen(false); setName(''); return }
      onError?.(error.message.toLowerCase().includes('duplicate') ? 'الاسم موجود بالفعل' : error.message)
      return
    }
    setBusy(false)
    clearCache('cats')
    onAdded(data as Category)
    setOpen(false)
    setName('')
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="mt-1 inline-flex items-center gap-1 text-[12px] font-bold text-brand-700 hover:text-brand-900 dark:text-cream-200">
        <Plus size={14} /> فئة جديدة
      </button>
    )
  }

  return (
    <div className="mt-1 flex items-center gap-1">
      <input autoFocus className="input !min-h-[40px] flex-1 text-sm" placeholder="اسم الفئة الجديدة"
        value={name} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
      <button type="button" className="btn-primary !min-h-[40px] !px-3" disabled={busy || !name.trim()} onClick={add}>
        <Check size={16} /> {busy ? '...' : 'إضافة'}
      </button>
      <button type="button" className="btn-ghost !min-h-[40px] !px-2" onClick={() => { setOpen(false); setName('') }}>
        <X size={16} />
      </button>
    </div>
  )
}
