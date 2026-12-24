import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Printer, Download, Save, Search, ArrowRight, Check, Plus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { cached, clearCache } from '../lib/cache'
import { enqueueDoc, isOffline, isNetworkError } from '../lib/offline'
import { printDocSheet } from '../lib/printDoc'
import { getXLSX } from '../lib/xlsx'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { Select } from '../components/Select'
import { NewCategoryButton } from '../components/NewCategory'
import { Modal, useToast } from '../components/ui'
import { cx, fmtQty, num, todayISO } from '../lib/utils'
import type { Category, Item, ItemStock, Section, Supplier, Unit } from '../lib/types'

/* صادر جديد — نفس استخدام شاشة الصادر في نظام المخازن:
   كل الأصناف تحت بعض، الفلاتر والبحث فوق، اللي فوق ثابت والأصناف بس هي اللي بتنزل وتطلع،
   والتنقل بين خانات الكميات بالإنتر والأسهم. */
export default function NewOutgoing({ type = 'out' }: { type?: 'out' | 'in' }) {
  const navigate = useNavigate()
  const { profile, can } = useAuth()
  const { settings } = useSettings()
  const toast = useToast()

  const [items, setItems] = useState<Item[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [cats, setCats] = useState<Category[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [supplierId, setSupplierId] = useState('')
  const [loading, setLoading] = useState(true)

  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'out'>('all')
  const [qty, setQty] = useState<Record<string, string>>({})
  const [date, setDate] = useState(todayISO())
  const [sectionId, setSectionId] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  /* الوارد: الأصناف مش ظاهرة — بتدوّر بالكود أو الاسم والصنف ييجي وتدوس عليه */
  const [picked, setPicked] = useState<string[]>([])
  const [units, setUnits] = useState<Unit[]>([])
  const [newOpen, setNewOpen] = useState(false)
  const [savingItem, setSavingItem] = useState(false)
  const [ni, setNi] = useState({ code: '', name: '', barcode: '', category_id: '', unit_id: '', min_qty: '0' })

  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const [it, st, ct, sc, sp, un] = await Promise.all([
        cached('items', 120000, async () => (await supabase.from('items').select('*, categories(name), units(name)').order('code')).data),
        cached('stock', 120000, async () => (await supabase.from('item_stock').select('*')).data),
        cached('cats', 300000, async () => (await supabase.from('categories').select('*').eq('is_active', true).order('sort_order')).data),
        cached('sections', 300000, async () => (await supabase.from('production_sections').select('*').eq('is_active', true).order('name')).data),
        cached('suppliers', 300000, async () => (await supabase.from('suppliers').select('*').eq('is_active', true).order('name')).data),
        cached('units', 300000, async () => (await supabase.from('units').select('*').eq('is_active', true).order('sort_order')).data),
      ])
      if (!alive) return
      setItems(((it as Item[]) || []).filter((i) => i.is_active !== false))
      const map: Record<string, number> = {}
      for (const s of (st as unknown as ItemStock[]) || []) map[s.item_id] = num(s.qty)
      setStock(map)
      setCats((ct as Category[]) || [])
      setSections((sc as Section[]) || [])
      if ((sc as Section[])?.length) setSectionId((sc as Section[])[0].id)
      setSuppliers((sp as Supplier[]) || [])
      setUnits((un as unknown as Unit[]) || [])
      if ((sp as Supplier[])?.length) setSupplierId((sp as Supplier[])[0].id)
      setLoading(false)
    })()
    return () => { alive = false }
  }, [])

  const rows = useMemo(() => {
    if (type === 'in') return items.filter((i) => picked.includes(i.id))
    /* الأصناف اللي دخلت كمية بتفضل ظاهرة فوق مهما بحثت بعدها — البحث مابيمسحش سطر داخل */
    const entered = items.filter((i) => num(qty[i.id]) > 0)
    const enteredIds = new Set(entered.map((i) => i.id))
    const t = q.trim().toLowerCase()
    const matched = items.filter((i) => {
      if (cat && i.category_id !== cat) return false
      const q0 = num(stock[i.id])
      if (stockFilter === 'in' && q0 <= 0) return false
      if (stockFilter === 'out' && q0 > 0) return false
      if (!t) return true
      return (i.name || '').toLowerCase().includes(t) || (i.code || '').toLowerCase().includes(t) || (i.barcode || '').includes(t)
    })
    return [...entered, ...matched.filter((i) => !enteredIds.has(i.id))]
  }, [items, stock, q, cat, stockFilter, type, picked, qty])

  const searchHits = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t || type !== 'in') return []
    return items.filter((i) => (i.name || '').toLowerCase().includes(t) || (i.code || '').toLowerCase().includes(t) || (i.barcode || '').includes(t)).slice(0, 40)
  }, [items, q, type])

  /* السطور بتتحسب من كل الأصناف اللي فيها كمية، مش من الجدول المفلتر */
  const lines = useMemo(
    () => items.filter((r) => num(qty[r.id]) > 0).map((r) => ({ item: r, qty: num(qty[r.id]) })),
    [items, qty],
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

  const nextItemCode = () => {
    const max = items.reduce((a, i) => {
      const m = /^P-(\d+)$/.exec(i.code || '')
      return m ? Math.max(a, Number(m[1])) : a
    }, 1000)
    return `P-${max + 1}`
  }

  const createItem = async () => {
    if (!ni.name.trim()) { toast('اسم الصنف مطلوب', 'err'); return }
    setSavingItem(true)
    const { data, error } = await supabase.from('items').insert({
      code: ni.code.trim() || nextItemCode(), name: ni.name.trim(), barcode: ni.barcode.trim() || null,
      category_id: ni.category_id || null, unit_id: ni.unit_id || null,
      min_qty: num(ni.min_qty), notes: null, is_active: true,
    }).select('*, categories(name), units(name)').single()
    setSavingItem(false)
    if (error) { toast(error.message.includes('duplicate') ? 'الكود مستخدم بالفعل' : 'تعذر حفظ الصنف: ' + error.message, 'err'); return }
    const created = data as unknown as Item
    setItems((p) => [...p, created])
    setPicked((p) => [...p, created.id])
    setNewOpen(false)
    setQ('')
    clearCache()
    toast(`اتضاف الصنف ${created.name} واتحط في الحركة`)
  }

  const save = async (mode: 'approve' | 'print' = 'approve') => {
    if (type === 'in' && !supplierId) { toast('اختر المورد', 'err'); return }
    if (type === 'out' && !sectionId) { toast('اختر القسم أو خط الإنتاج', 'err'); return }
    if (lines.length === 0) { toast('أدخل كمية لصنف واحد على الأقل', 'err'); return }
    if (type === 'out') {
      for (const l of lines) {
        if (l.qty > num(stock[l.item.id])) { toast(`الرصيد غير كافٍ للصنف ${l.item.name}`, 'err'); return }
      }
    }
    setBusy(true)
    const payload = {
      type,
      docDate: date,
      supplierId: type === 'in' ? supplierId : null,
      sectionId: type === 'out' ? sectionId : null,
      workOrder: null,
      receiver: null,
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
        clearCache(); navigate(type === 'in' ? '/incoming' : '/outgoing'); return
      }
      const { data: no, error: e1 } = await supabase.rpc('next_doc_no', { p_type: type })
      if (e1) throw e1
      const { data: doc, error: e2 } = await supabase.from('documents').insert({
        doc_type: type, doc_no: no as string, doc_date: date, status: 'draft',
        section_id: type === 'out' ? sectionId : null,
        supplier_id: type === 'in' ? supplierId : null, notes: notes || null,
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
      if (mode === 'print') { printDocOf(no as string, 'approved'); return }
      navigate(type === 'in' ? '/incoming' : '/outgoing')
    } catch (e) {
      if (isNetworkError(e)) {
        enqueueDoc(payload)
        toast('النت قاطع — الحركة اتسجلت على الجهاز وهتترفع أول ما يرجع')
        navigate(type === 'in' ? '/incoming' : '/outgoing')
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

  const printDocOf = (docNo: string, status: 'draft' | 'approved') => {
    const draft = {
      doc_no: docNo,
      doc_type: type,
      doc_date: date,
      status,
      notes: notes || null,
      production_sections: type === 'out' ? (sections.find((x) => x.id === sectionId) || null) : null,
      suppliers: type === 'in' ? (suppliers.find((x) => x.id === supplierId) || null) : null,
      reason: null,
      document_lines: lines.map((l, i) => ({
        qty: l.qty, position: i, counted_qty: null, line_kind: 'normal',
        items: { code: l.item.code, name: l.item.name, barcode: l.item.barcode, units: l.item.units },
      })),
    } as unknown as Parameters<typeof printDocSheet>[0]
    printDocSheet(draft, { company: settings?.company_name || 'جلاسبي فارما', user: profile?.full_name || '', role: '', logo: settings?.logo_url || null })
  }

  const sectionOptions = sections.map((s) => ({ value: s.id, label: s.name }))
  const catOptions = [{ value: '', label: 'كل التصنيفات' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]

  return (
    <div className="flex flex-col h-[calc(100dvh-176px)] lg:h-[calc(100dvh-136px)]">
      {/* ===== الشريط الثابت ===== */}
      <div className="shrink-0 space-y-3 pb-3 no-print">
        <div className="flex items-center gap-2">
          <button className="btn-ghost !min-h-[44px]" onClick={() => navigate(type === 'in' ? '/incoming' : '/outgoing')}><ArrowRight size={18} /> رجوع</button>
          <h1 className="text-xl font-extrabold text-brand-800 dark:text-cream-100">{type === 'in' ? 'وارد جديد' : 'صادر جديد'}</h1>
          <span className="text-sm text-brand-700/60 dark:text-cream-300/60 num">{lines.length} صنف · {fmtQty(totalQty)}</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
          <label className="block">
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">التاريخ</span>
            <input type="date" className="input w-full" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div>
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">{type === 'in' ? 'المورد *' : 'القسم / خط الإنتاج *'}</span>
            {type === 'in'
              ? <Select value={supplierId} onChange={setSupplierId} options={suppliers.map((x) => ({ value: x.id, label: x.name }))} placeholder="اختر المورد" />
              : <Select value={sectionId} onChange={setSectionId} options={sectionOptions} placeholder="اختر القسم" />}
          </div>
          <label className="block">
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">تعليق على المستند</span>
            <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="تعليق يظهر مع المستند (اختياري)" />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-brand-700/40" />
            <input className="input pr-11 w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder={type === 'in' ? 'ابحث بالكود أو الاسم أو الباركود ودوس على الصنف' : 'ابحث بالاسم أو الباركود أو الكود'} />
          </div>
          <div className="w-[170px]"><Select value={cat} onChange={setCat} options={catOptions} /></div>
          <div className="w-[150px]">
            <Select value={stockFilter} onChange={(v) => setStockFilter(v as 'all' | 'in' | 'out')}
              options={[{ value: 'all', label: 'الكل' }, { value: 'in', label: 'رصيد' }, { value: 'out', label: 'بدون رصيد' }]} />
          </div>
          {type === 'in' && (
            <button className="btn-ghost !min-h-[44px]" onClick={() => { setNi({ code: nextItemCode(), name: '', barcode: '', category_id: cats[0]?.id || '', unit_id: units[0]?.id || '', min_qty: '0' }); setNewOpen(true) }}>
              <Plus size={18} /> صنف جديد
            </button>
          )}
          <button className="btn-ghost !min-h-[44px]" onClick={exportExcel} disabled={!can(type === 'in' ? 'incoming' : 'outgoing', 'export')}><Download size={18} /> إكسل</button>
          <button className="btn-ghost !min-h-[44px]" onClick={() => save('print')} disabled={busy}>
            <Printer size={18} /> حفظ وطباعة
          </button>
          <button className="btn-primary !min-h-[44px]" onClick={() => save('approve')} disabled={busy}>
            <Save size={18} /> {busy ? 'جاري الحفظ…' : 'حفظ واعتماد'}
          </button>
        </div>
      </div>

      {/* ===== نتائج البحث في الوارد: دوس على الصنف يضاف ===== */}
      {type === 'in' && q.trim() !== '' && (
        <div className="shrink-0 mb-2 max-h-[38vh] overflow-y-auto rounded-bento border border-cream-300 dark:border-[#24382c] bg-white dark:bg-[#132019] no-print">
          <div className="sticky top-0 z-10 bg-cream-100 dark:bg-[#1b2a22] px-3 py-1.5 text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">نتائج البحث — دوس على الصنف يضاف للحركة</div>
          {searchHits.length === 0 && <p className="p-4 text-center text-sm text-brand-700/60">مفيش صنف بالكود أو الاسم ده — اضغط «صنف جديد»</p>}
          {searchHits.map((it) => {
            const already = picked.includes(it.id)
            const avail = num(stock[it.id])
            return (
              <button key={it.id} onClick={() => { if (!already) setPicked((p) => [...p, it.id]); setQ('') }}
                className="w-full flex items-center gap-2 px-3 py-2 border-t border-cream-200 dark:border-[#1e2f26] text-right hover:bg-cream-50 dark:hover:bg-[#1b2a22]">
                <span className="num text-xs text-brand-700/70 dark:text-cream-300/70 w-[70px]">{it.code}</span>
                <span className="flex-1 font-semibold text-sm">{it.name}</span>
                <span className="text-xs text-brand-700/60 dark:text-cream-300/60">{it.units?.name || ''}</span>
                <span className={cx('rounded-full px-2 py-0.5 text-xs font-bold num', avail <= 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-50 text-emerald-700')}>{fmtQty(avail)}</span>
                {already ? <Check size={16} className="text-emerald-600" /> : <Plus size={16} className="text-brand-700/50" />}
              </button>
            )
          })}
        </div>
      )}

      {/* ===== الأصناف: هي الوحيدة اللي بتنزل وتطلع ===== */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-bento border border-cream-300 dark:border-[#24382c] bg-white dark:bg-[#132019]">
        <table className="w-full table-fixed text-sm">
          <thead className="sticky top-0 z-10 bg-cream-100 dark:bg-[#1b2a22]">
            <tr className="text-right text-[12px] text-brand-800/80 dark:text-cream-200/80">
              <th className="px-3 py-2 font-bold w-[9%]">الكود</th>
              <th className="px-3 py-2 font-bold w-[15%]">الباركود</th>
              <th className="px-3 py-2 font-bold w-[31%] text-right">الصنف</th>
              <th className="px-2 py-2 font-bold w-[11%] text-center">الكمية</th>
              <th className="px-2 py-2 font-bold w-[13%] text-center">المتاح</th>
              <th className="px-3 py-2 font-bold w-[16%]">التصنيف</th>
              <th className="w-[5%]"></th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="p-6 text-center text-brand-700/60">جاري التحميل…</td></tr>}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={7} className="p-8 text-center text-brand-700/60">
                {type === 'in' ? 'ابحث بالكود أو الاسم فوق، ودوس على الصنف ييجي هنا — أو اضغط «صنف جديد» لو مش موجود' : 'لا توجد أصناف مطابقة'}
              </td></tr>
            )}
            {rows.map((it) => {
              const avail = num(stock[it.id])
              return (
                <tr key={it.id} className={cx('border-t border-cream-200 dark:border-[#1e2f26]',
                    num(qty[it.id]) > 0 && avail <= 0 ? 'bg-red-50 dark:bg-red-950/30' : '')}>
                  <td className="px-3 py-1.5 num text-brand-800/80 dark:text-cream-200/80 whitespace-nowrap">{it.code}</td>
                  <td className="px-3 py-1.5 num whitespace-nowrap">
                    <span className="inline-block rounded-md bg-brand-50 dark:bg-[#1b2a22] px-2 py-0.5 text-[12px] font-bold text-brand-700 dark:text-emerald-300">{it.barcode || '—'}</span>
                  </td>
                  <td className="px-3 py-1.5 font-semibold truncate text-right">{it.name}</td>
                  <td className="px-2 py-1.5">
                    <input
                      data-qty={it.id}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      className={cx('input w-full text-center num !min-h-[42px] font-bold',
                        num(qty[it.id]) > 0 && avail <= 0 ? '!border-red-500 !text-red-700' : '')}
                      value={qty[it.id] ?? ''}
                      onChange={(e) => setQtyFor(it.id, e.target.value)}
                      onKeyDown={(e) => onQtyKey(e, it.id)}
                      placeholder="0"
                    />
                  </td>
                  <td className="px-2 py-1.5 text-center whitespace-nowrap">
                    <span className={cx('inline-block min-w-[92px] rounded-xl border px-3 py-1 text-[16px] font-extrabold num shadow-sm',
                      avail <= 0
                        ? 'border-red-300 bg-red-100 text-red-800'
                        : avail <= num(it.min_qty)
                          ? 'border-amber-300 bg-amber-100 text-amber-900'
                          : 'border-emerald-300 bg-emerald-100 text-emerald-900')}>
                      {fmtQty(avail)}
                    </span>
                  </td>
                  <td className="px-3 py-1.5">
                    <span className="inline-block rounded-md bg-cream-200 px-2 py-0.5 text-[12px] font-bold text-brand-700 dark:bg-[#24382c] dark:text-cream-200">{it.categories?.name || '—'}</span>
                  </td>
                  <td className="text-center">{num(qty[it.id]) > 0 && avail > 0 && <Check size={16} className="text-emerald-600 inline" />}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* ===== شريط الإجمالي تحت: عدد الأصناف وإجمالي القطع زي الـERP ===== */}
      <div className="shrink-0 mt-2 flex items-center justify-between gap-3 rounded-bento border border-cream-300 bg-white px-4 py-2 shadow-sm no-print dark:border-[#24382c] dark:bg-[#132019]">
        <span className="text-sm font-bold text-brand-700/80 dark:text-cream-300/80">
          عدد الأصناف: <span className="num text-[16px] font-extrabold text-brand-900 dark:text-cream-100">{lines.length}</span>
        </span>
        <span className="text-sm font-bold text-brand-700/80 dark:text-cream-300/80">
          إجمالي القطع: <span className="num text-[18px] font-extrabold text-emerald-800 dark:text-emerald-300">{fmtQty(totalQty)}</span>
        </span>
      </div>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="صنف جديد">
        <div className="space-y-2">
          <label className="block"><span className="text-[11px] font-bold text-brand-700/70">كود الصنف (النظام بيولّده)</span>
            <input className="input w-full num" value={ni.code} onChange={(e) => setNi({ ...ni, code: e.target.value })} /></label>
          <label className="block"><span className="text-[11px] font-bold text-brand-700/70">اسم الصنف *</span>
            <input className="input w-full" value={ni.name} onChange={(e) => setNi({ ...ni, name: e.target.value })} /></label>
          <label className="block"><span className="text-[11px] font-bold text-brand-700/70">الباركود (اختياري)</span>
            <input className="input w-full num" value={ni.barcode} onChange={(e) => setNi({ ...ni, barcode: e.target.value })} placeholder="الرقم المطبوع على العلبة — مش كود الصنف" /></label>
          <div className="grid grid-cols-2 gap-2">
            <div><span className="text-[11px] font-bold text-brand-700/70">التصنيف</span>
              <Select value={ni.category_id} onChange={(v) => setNi({ ...ni, category_id: v })} options={cats.map((c) => ({ value: c.id, label: c.name }))} />
              <NewCategoryButton cats={cats} onError={(m) => toast('تعذر إضافة الفئة: ' + m, 'err')}
                onAdded={(c) => { setCats((prev) => [...prev, c]); setNi((f) => ({ ...f, category_id: c.id })); toast('تمت إضافة الفئة: ' + c.name) }} /></div>
            <div><span className="text-[11px] font-bold text-brand-700/70">الوحدة</span>
              <Select value={ni.unit_id} onChange={(v) => setNi({ ...ni, unit_id: v })} options={units.map((u) => ({ value: u.id, label: u.name }))} /></div>
          </div>
          <label className="block"><span className="text-[11px] font-bold text-brand-700/70">حد الطلب</span>
            <input className="input w-full num" value={ni.min_qty} onChange={(e) => setNi({ ...ni, min_qty: e.target.value })} /></label>
          <div className="flex justify-end gap-2 pt-1">
            <button className="btn-ghost" onClick={() => setNewOpen(false)}><X size={18} /> إلغاء</button>
            <button className="btn-primary" disabled={savingItem} onClick={createItem}><Save size={18} /> {savingItem ? 'جاري الحفظ…' : 'حفظ الصنف'}</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
