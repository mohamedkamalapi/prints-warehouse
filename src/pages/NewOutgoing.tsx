import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Printer, Download, Save, Search, ArrowRight } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { cached, clearCache } from '../lib/cache'
import { enqueueDoc, isOffline, isNetworkError } from '../lib/offline'
import { getXLSX } from '../lib/xlsx'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { Select } from '../components/Select'
import { useToast } from '../components/ui'
import { fmtQty, num, todayISO } from '../lib/utils'
import type { Category, Item, ItemStock, Section } from '../lib/types'

/* صادر جديد — نفس استخدام شاشة الصادر في نظام المخازن:
   كل الأصناف تحت بعض، الفلاتر والبحث فوق، اللي فوق ثابت والأصناف بس هي اللي بتنزل وتطلع،
   والتنقل بين خانات الكميات بالإنتر والأسهم. */
export default function NewOutgoing() {
  const navigate = useNavigate()
  const { profile, can } = useAuth()
  const { settings } = useSettings()
  const toast = useToast()

  const [items, setItems] = useState<Item[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [cats, setCats] = useState<Category[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [loading, setLoading] = useState(true)

  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [onlyAvailable, setOnlyAvailable] = useState(true)
  const [qty, setQty] = useState<Record<string, string>>({})
  const [date, setDate] = useState(todayISO())
  const [sectionId, setSectionId] = useState('')
  const [receiver, setReceiver] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const [it, st, ct, sc] = await Promise.all([
        cached('items', 120000, async () => (await supabase.from('items').select('*, categories(name), units(name)').order('code')).data),
        cached('stock', 120000, async () => (await supabase.from('item_stock').select('*')).data),
        cached('cats', 300000, async () => (await supabase.from('categories').select('*').eq('is_active', true).order('sort_order')).data),
        cached('sections', 300000, async () => (await supabase.from('production_sections').select('*').eq('is_active', true).order('name')).data),
      ])
      if (!alive) return
      setItems(((it as Item[]) || []).filter((i) => i.is_active !== false))
      const map: Record<string, number> = {}
      for (const s of (st as unknown as ItemStock[]) || []) map[s.item_id] = num(s.qty)
      setStock(map)
      setCats((ct as Category[]) || [])
      setSections((sc as Section[]) || [])
      if ((sc as Section[])?.length) setSectionId((sc as Section[])[0].id)
      setLoading(false)
    })()
    return () => { alive = false }
  }, [])

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return items.filter((i) => {
      if (cat && i.category_id !== cat) return false
      const q0 = num(stock[i.id])
      if (onlyAvailable && q0 <= 0) return false
      if (!t) return true
      return (i.name || '').toLowerCase().includes(t) || (i.code || '').toLowerCase().includes(t) || (i.barcode || '').includes(t)
    })
  }, [items, stock, q, cat, onlyAvailable])

  const lines = useMemo(
    () => rows.filter((r) => num(qty[r.id]) > 0).map((r) => ({ item: r, qty: num(qty[r.id]) })),
    [rows, qty],
  )
  const totalQty = lines.reduce((a, l) => a + l.qty, 0)

  /* الإنتر والسهم ↓ ينقلوا للخانة اللي تحت، و↑ للخانة اللي فوق */
  const onQtyKey = (e: React.KeyboardEvent<HTMLInputElement>, id: string) => {
    const down = e.key === 'Enter' || e.key === 'ArrowDown'
    const up = e.key === 'ArrowUp'
    if (!down && !up) return
    e.preventDefault()
    const inputs = [...document.querySelectorAll<HTMLInputElement>('[data-qty]')]
    const k = inputs.findIndex((el) => el.dataset.qty === id)
    const next = down ? inputs[k + 1] : inputs[k - 1]
    if (next) { next.focus(); next.select(); next.scrollIntoView({ block: 'nearest' }) }
  }

  const setQtyFor = (id: string, v: string) => {
    const clean = v.replace(/[^\d.]/g, '')
    setQty((p) => ({ ...p, [id]: clean }))
  }

  const save = async () => {
    if (!sectionId) { toast('اختر القسم أو خط الإنتاج', 'err'); return }
    if (lines.length === 0) { toast('أدخل كمية لصنف واحد على الأقل', 'err'); return }
    for (const l of lines) {
      if (l.qty > num(stock[l.item.id])) { toast(`الرصيد غير كافٍ للصنف ${l.item.name}`, 'err'); return }
    }
    setBusy(true)
    const payload = {
      type: 'out' as const,
      docDate: date,
      supplierId: null,
      sectionId,
      workOrder: null,
      receiver: receiver || null,
      originalDoc: null,
      reason: null,
      notes: notes || null,
      createdBy: profile?.id || null,
      createdByName: profile?.full_name || null,
      approve: true,
      lines: lines.map((l, idx) => ({
        item_id: l.item.id, qty: l.qty, line_kind: 'normal', counted_qty: null, position: idx,
      })),
    }
    try {
      if (isOffline()) {
        enqueueDoc(payload)
        toast('النت قاطع — الحركة اتسجلت على الجهاز وهتترفع أول ما يرجع')
        clearCache(); navigate('/outgoing'); return
      }
      const { data: no, error: e1 } = await supabase.rpc('next_doc_no', { p_type: 'out' })
      if (e1) throw e1
      const { data: doc, error: e2 } = await supabase.from('documents').insert({
        doc_type: 'out', doc_no: no as string, doc_date: date, status: 'draft',
        section_id: sectionId, receiver: receiver || null, notes: notes || null,
        created_by: profile?.id || null, created_by_name: profile?.full_name || null,
      }).select().single()
      if (e2) throw e2
      const { error: e3 } = await supabase.from('document_lines').insert(
        payload.lines.map((l) => ({ document_id: (doc as { id: string }).id, item_id: l.item_id, qty: l.qty, line_kind: 'normal', position: l.position })),
      )
      if (e3) throw e3
      const { error: e4 } = await supabase.rpc('approve_document', { p_id: (doc as { id: string }).id })
      if (e4) throw e4
      toast(`تم حفظ واعتماد ${no as string}`)
      clearCache()
      navigate('/outgoing')
    } catch (e) {
      if (isNetworkError(e)) {
        enqueueDoc(payload)
        toast('النت قاطع — الحركة اتسجلت على الجهاز وهتترفع أول ما يرجع')
        navigate('/outgoing')
      } else {
        toast((e as { message?: string })?.message || 'تعذر الحفظ', 'err')
      }
    } finally {
      setBusy(false)
    }
  }

  const exportExcel = async () => {
    const XLSX = await getXLSX()
    const data = lines.map((l) => ({
      الكود: l.item.code, الصنف: l.item.name, الكمية: l.qty, الوحدة: l.item.units?.name || 'قطعة',
    }))
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ الكود: '', الصنف: '', الكمية: '', الوحدة: '' }])
    XLSX.utils.book_append_sheet(wb, ws, 'صادر')
    XLSX.writeFile(wb, `صادر ${date}.xlsx`)
  }

  const printSheet = () => window.print()

  const sectionOptions = sections.map((s) => ({ value: s.id, label: s.name }))
  const catOptions = [{ value: '', label: 'كل التصنيفات' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]

  return (
    <div className="flex flex-col h-[calc(100dvh-176px)] lg:h-[calc(100dvh-136px)]">
      {/* ===== الشريط الثابت ===== */}
      <div className="shrink-0 space-y-3 pb-3 no-print">
        <div className="flex items-center gap-2">
          <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => navigate('/outgoing')} aria-label="رجوع"><ArrowRight size={18} /></button>
          <h1 className="text-xl font-extrabold text-brand-800 dark:text-cream-100">صادر جديد</h1>
          <span className="text-sm text-brand-700/60 dark:text-cream-300/60 num">{lines.length} صنف · {fmtQty(totalQty)}</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <label className="block">
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">التاريخ</span>
            <input type="date" className="input w-full" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div>
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">القسم / خط الإنتاج *</span>
            <Select value={sectionId} onChange={setSectionId} options={sectionOptions} placeholder="اختر القسم" />
          </div>
          <label className="block">
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">المستلم</span>
            <input className="input w-full" value={receiver} onChange={(e) => setReceiver(e.target.value)} placeholder="اسم المستلم" />
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">ملاحظات</span>
            <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات (اختياري)" />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-brand-700/40" />
            <input className="input pr-11 w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الباركود أو الكود" />
          </div>
          <div className="w-[170px]"><Select value={cat} onChange={setCat} options={catOptions} /></div>
          <button
            className={`btn-ghost !min-h-[44px] ${onlyAvailable ? '!bg-brand !text-white' : ''}`}
            onClick={() => setOnlyAvailable((v) => !v)}>
            المتاح فقط
          </button>
          <button className="btn-ghost !min-h-[44px]" onClick={printSheet}><Printer size={18} /> طباعة</button>
          <button className="btn-ghost !min-h-[44px]" onClick={exportExcel} disabled={!can('outgoing', 'export')}><Download size={18} /> إكسل</button>
          <button className="btn-primary !min-h-[44px]" onClick={save} disabled={busy}>
            <Save size={18} /> {busy ? 'جاري الحفظ…' : 'حفظ واعتماد'}
          </button>
        </div>
      </div>

      {/* ===== الأصناف: هي الوحيدة اللي بتنزل وتطلع ===== */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-bento border border-cream-300 dark:border-[#24382c] bg-white dark:bg-[#132019]">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-cream-100 dark:bg-[#1b2a22]">
            <tr className="text-right text-[12px] text-brand-800/80 dark:text-cream-200/80">
              <th className="px-3 py-2 font-bold">الكود</th>
              <th className="px-3 py-2 font-bold">الصنف</th>
              <th className="px-3 py-2 font-bold">التصنيف</th>
              <th className="px-3 py-2 font-bold">المتاح</th>
              <th className="px-3 py-2 font-bold w-[130px]">الكمية</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={5} className="p-6 text-center text-brand-700/60">جاري التحميل…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-brand-700/60">لا توجد أصناف مطابقة</td></tr>}
            {rows.map((it) => {
              const avail = num(stock[it.id])
              return (
                <tr key={it.id} className="border-t border-cream-200 dark:border-[#1e2f26]">
                  <td className="px-3 py-1.5 num text-brand-800/80 dark:text-cream-200/80">{it.code}</td>
                  <td className="px-3 py-1.5 font-semibold">{it.name}</td>
                  <td className="px-3 py-1.5 text-brand-700/70 dark:text-cream-300/70">{it.categories?.name || '—'}</td>
                  <td className={`px-3 py-1.5 num ${avail <= 0 ? 'text-red-600 font-bold' : ''}`}>{fmtQty(avail)}</td>
                  <td className="px-3 py-1.5">
                    <input
                      data-qty={it.id}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      className="input w-full text-center num"
                      value={qty[it.id] ?? ''}
                      onChange={(e) => setQtyFor(it.id, e.target.value)}
                      onKeyDown={(e) => onQtyKey(e, it.id)}
                      placeholder="0"
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
