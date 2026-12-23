import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ClipboardCheck, Save, CheckCircle2, Printer, RefreshCw, Search, Check, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useRefreshSignal } from '../lib/useRefresh'
import { useAuth } from '../context/AuthContext'
import { Modal, useToast } from '../components/ui'
import { Select } from '../components/Select'
import { printArea } from '../lib/print'
import { cx, fmtQty, num, todayISO } from '../lib/utils'
import type { Category, Doc, Item, ItemStock } from '../lib/types'

interface CountRow { item: Item; system: number; counted: string }

/* جرد المخزون — كل اللي فوق ثابت والأصناف بس هي اللي بتنزل وتطلع،
   وزرار «تسوية الجرد» ظاهر دايمًا في الشريط الثابت مع عدّاد اللي اتجرد والفرق. */
export default function StockCount() {
  const refreshN = useRefreshSignal()
  const { can, profile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [items, setItems] = useState<Item[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [cats, setCats] = useState<Category[]>([])
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [onlyCounted, setOnlyCounted] = useState(false)
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'out'>('all')
  const [date, setDate] = useState(todayISO())
  const [reason, setReason] = useState('تسوية جرد')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Doc | null>(null)
  const [confirmSave, setConfirmSave] = useState(false)
  const [confirmNew, setConfirmNew] = useState(false)
  const [diffTab, setDiffTab] = useState<'all' | 'up' | 'down'>('all')

  const load = async () => {
    setLoading(true)
    const [it, st, ct] = await Promise.all([
      supabase.from('items').select('*, categories(name), units(name)').eq('is_active', true).order('code'),
      supabase.from('item_stock').select('*'),
      supabase.from('categories').select('*').eq('is_active', true).order('sort_order'),
    ])
    setItems((it.data as Item[]) || [])
    const map: Record<string, number> = {}
    for (const s of (st.data as ItemStock[]) || []) map[s.item_id] = num(s.qty)
    setStock(map)
    setCats((ct.data as Category[]) || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [refreshN])

  const rows: CountRow[] = useMemo(() => {
    const term = q.trim().toLowerCase()
    return items
      .filter((i) => {
        if (term && !(i.name.toLowerCase().includes(term) || i.code.toLowerCase().includes(term) || (i.barcode || '').includes(term))) return false
        if (cat && i.category_id !== cat) return false
        if (onlyCounted && (counts[i.id] === undefined || counts[i.id] === '')) return false
        const sys = num(stock[i.id])
        if (stockFilter === 'in' && sys <= 0) return false
        if (stockFilter === 'out' && sys > 0) return false
        return true
      })
      .map((i) => ({ item: i, system: num(stock[i.id]), counted: counts[i.id] ?? '' }))
  }, [items, stock, q, cat, counts, onlyCounted, stockFilter])

  const diffOf = (r: CountRow) => (r.counted === '' ? null : num(r.counted) - r.system)
  const diffs = rows.map((r) => ({ r, d: diffOf(r) })).filter((x) => x.d !== null && x.d !== 0)
  const countedCount = rows.filter((r) => r.counted !== '').length
  const increases = diffs.filter((x) => (x.d as number) > 0).length
  const decreases = diffs.filter((x) => (x.d as number) < 0).length
  const net = diffs.reduce((a, x) => a + (x.d as number), 0)
  const upQty = diffs.filter((x) => (x.d as number) > 0).reduce((a, x) => a + (x.d as number), 0)
  const downQty = diffs.filter((x) => (x.d as number) < 0).reduce((a, x) => a + (x.d as number), 0)
  const shown = diffTab === 'up'
    ? rows.filter((r) => (diffOf(r) ?? 0) > 0)
    : diffTab === 'down'
      ? rows.filter((r) => (diffOf(r) ?? 0) < 0)
      : rows

  const newCount = () => {
    setCounts({})
    setDate(todayISO())
    setNotes('')
    setReason('تسوية جرد')
    setOnlyCounted(false)
    setConfirmNew(false)
    toast('جرد جديد — ابدأ إدخال الكميات الفعلية')
  }

  const save = async (approve: boolean) => {
    if (diffs.length === 0) { toast('لا يوجد فرق — أدخل الكميات الفعلية أولًا', 'err'); return }
    setBusy(true)
    setConfirmSave(false)
    try {
      const { data: no, error: e1 } = await supabase.rpc('next_doc_no', { p_type: 'adjust' })
      if (e1) throw e1
      const { data: doc, error: e2 } = await supabase.from('documents').insert({
        doc_type: 'adjust', doc_no: no as string, doc_date: date, status: 'draft',
        reason: reason || 'تسوية جرد', notes: notes || null,
        created_by: profile?.id || null, created_by_name: profile?.full_name || null,
      }).select().single()
      if (e2) throw e2
      const docId = (doc as Doc).id
      const { error: e3 } = await supabase.from('document_lines').insert(diffs.map((x, idx) => ({
        document_id: docId, item_id: x.r.item.id, qty: Math.abs(x.d as number),
        line_kind: (x.d as number) > 0 ? 'normal' : 'return',
        counted_qty: num(x.r.counted), position: idx,
      })))
      if (e3) throw e3
      if (approve) {
        const { error: e4 } = await supabase.rpc('approve_document', { p_id: docId })
        if (e4) throw e4
      }
      const full = { ...(doc as Doc), document_lines: diffs.map((x, idx) => ({
        id: String(idx), item_id: x.r.item.id, qty: Math.abs(x.d as number),
        line_kind: (x.d as number) > 0 ? 'normal' as const : 'return' as const,
        items: { code: x.r.item.code, name: x.r.item.name, units: x.r.item.units || null },
      })) }
      setDone(full)
      toast(approve ? 'تم حفظ الجرد واعتماده وتحديث الأرصدة' : 'تم حفظ الجرد كمسودة (لم يتغير الرصيد)')
      setCounts({})
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'تعذر حفظ الجرد', 'err')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="p-6 text-center text-brand-700/60">جاري تحميل الأصناف…</div>

  const catOptions = [{ value: '', label: 'كل التصنيفات' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]

  return (
    <div className="flex flex-col h-[calc(100dvh-176px)] lg:h-[calc(100dvh-136px)]">
      {/* ===== الشريط الثابت ===== */}
      <div className="shrink-0 space-y-3 pb-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-extrabold text-brand-800 dark:text-cream-100">جرد المخزون</h1>
          <span className="text-sm text-brand-700/60 dark:text-cream-300/60 num">اتجرد {countedCount} من {rows.length}</span>
          <div className="flex-1" />
          <button className="btn-ghost !min-h-[40px]" onClick={() => setConfirmNew(true)}><ClipboardCheck size={18} /> جرد جديد</button>
          <button className="btn-ghost !min-h-[40px]" onClick={load}><RefreshCw size={18} /> تحديث</button>
          <button className="btn-ghost !min-h-[40px]" onClick={() => printArea()}><Printer size={18} /> طباعة</button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
          <label className="block">
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">تاريخ الجرد</span>
            <input type="date" className="input w-full" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">سبب التسوية</span>
            <input className="input w-full" value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-brand-700/70 dark:text-cream-300/70">ملاحظات</span>
            <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="اختياري" />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-brand-700/40" />
            <input className="input pr-11 w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الباركود أو الكود" />
          </div>
          <div className="w-[170px]"><Select value={cat} onChange={setCat} options={catOptions} /></div>
          <div className="w-[150px]">
            <Select value={stockFilter} onChange={(v) => setStockFilter(v as 'all' | 'in' | 'out')}
              options={[{ value: 'all', label: 'الكل' }, { value: 'in', label: 'رصيد' }, { value: 'out', label: 'بدون رصيد' }]} />
          </div>
          <button onClick={() => setOnlyCounted(!onlyCounted)} className={cx('tab', onlyCounted && 'tab-active')}>المجرود فقط</button>
          <button className="btn-ghost !min-h-[44px]" disabled={busy || !can('returns', 'add') || diffs.length === 0} onClick={() => save(false)}>
            <Save size={18} /> حفظ الجرد
          </button>
          <button className="btn-primary !min-h-[44px]" disabled={busy || !can('returns', 'add') || diffs.length === 0} onClick={() => setConfirmSave(true)}>
            <CheckCircle2 size={18} /> {busy ? 'جاري الحفظ…' : 'تسوية الجرد'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => setDiffTab('all')}
            className={cx('rounded-bento border px-4 py-2.5 text-right transition-colors',
              diffTab === 'all' ? 'border-gold bg-gold-soft shadow-sm' : 'border-cream-300 bg-white hover:bg-cream-50 dark:border-[#24382c] dark:bg-[#132019]')}>
            <span className="block text-[12px] font-bold text-brand-900/70 dark:text-cream-300/70">الفرق</span>
            <span className="mt-0.5 flex items-baseline gap-2">
              <span className="text-[26px] leading-none font-extrabold num text-brand-900 dark:text-cream-100">{diffs.length}</span>
              <span className="text-[15px] font-bold num text-brand-800/80 dark:text-cream-200/80">{fmtQty(net)}</span>
            </span>
          </button>
          <button onClick={() => setDiffTab('up')}
            className={cx('rounded-bento border px-4 py-2.5 text-right transition-colors',
              diffTab === 'up' ? 'border-emerald-500 bg-emerald-100 shadow-sm' : 'border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30')}>
            <span className="block text-[12px] font-bold text-emerald-800/80 dark:text-emerald-300/80">زيادة</span>
            <span className="mt-0.5 flex items-baseline gap-2">
              <span className="text-[26px] leading-none font-extrabold num text-emerald-800 dark:text-emerald-300">{increases}</span>
              <span className="text-[15px] font-bold num text-emerald-700 dark:text-emerald-400">{fmtQty(upQty)}</span>
            </span>
          </button>
          <button onClick={() => setDiffTab('down')}
            className={cx('rounded-bento border px-4 py-2.5 text-right transition-colors',
              diffTab === 'down' ? 'border-red-500 bg-red-100 shadow-sm' : 'border-red-200 bg-red-50/60 hover:bg-red-50 dark:border-red-900 dark:bg-red-950/30')}>
            <span className="block text-[12px] font-bold text-red-700/80 dark:text-red-300/80">ناقص</span>
            <span className="mt-0.5 flex items-baseline gap-2">
              <span className="text-[26px] leading-none font-extrabold num text-red-700 dark:text-red-300">{decreases}</span>
              <span className="text-[15px] font-bold num text-red-600 dark:text-red-400">{fmtQty(downQty)}</span>
            </span>
          </button>
        </div>
      </div>

      {/* ===== الأصناف: هي الوحيدة اللي بتنزل وتطلع ===== */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-bento border border-cream-300 dark:border-[#24382c] bg-white dark:bg-[#132019] print-area">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-cream-100 dark:bg-[#1b2a22]">
            <tr className="text-right text-[12px] text-brand-800/80 dark:text-cream-200/80">
              <th className="px-3 py-2 font-bold">الكود</th>
              <th className="px-3 py-2 font-bold">الصنف</th>
              <th className="px-3 py-2 font-bold">الوحدة</th>
              <th className="px-2 py-2 font-bold text-center">رصيد النظام</th>
              <th className="px-2 py-2 font-bold text-center w-[130px]">الكمية الفعلية</th>
              <th className="px-2 py-2 font-bold text-center w-[90px]">الفرق</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-brand-700/60">{diffTab === 'all' ? 'مفيش فروق لسه — أدخل الكميات الفعلية' : 'مفيش أصناف في التاب ده'}</td></tr>}
            {shown.map((r) => {
              const d = diffOf(r)
              const filled = r.counted !== ''
              return (
                <tr key={r.item.id} className={cx('border-t border-cream-200 dark:border-[#1e2f26]',
                  d === null ? '' : d > 0 ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : d < 0 ? 'bg-red-50/60 dark:bg-red-950/20' : '')}>
                  <td className="px-3 py-1.5 num text-brand-800/80 dark:text-cream-200/80 whitespace-nowrap">{r.item.code}</td>
                  <td className="px-3 py-1.5 font-semibold">{r.item.name}</td>
                  <td className="px-3 py-1.5 text-xs text-brand-700/70 dark:text-cream-300/70">{r.item.units?.name || '—'}</td>
                  <td className="px-2 py-1.5 text-center">
                    <span className={cx('inline-block rounded-full px-2 py-0.5 text-sm font-extrabold num',
                      r.system <= 0 ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300')}>
                      {fmtQty(r.system)}
                    </span>
                  </td>
                  <td className="px-2 py-1">
                    <div className="flex items-center gap-1">
                      <input type="number" inputMode="numeric" className="input !min-h-[38px] text-center num"
                        value={r.counted} placeholder="—"
                        onChange={(e) => setCounts((p) => ({ ...p, [r.item.id]: e.target.value }))} />
                      {filled && <Check size={16} className="text-emerald-600 shrink-0" />}
                    </div>
                  </td>
                  <td className={cx('px-2 py-1.5 text-center text-sm font-bold num',
                    d === null ? 'text-brand-700/30' : d > 0 ? 'text-emerald-700' : d < 0 ? 'text-red-600' : 'text-brand-700/40')}>
                    {d === null ? '—' : (d > 0 ? '+' : '') + fmtQty(d)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* تأكيد التسوية قبل ترحيلها */}
      <Modal open={confirmSave} onClose={() => setConfirmSave(false)} title="تأكيد تسوية الجرد">
        <div className="space-y-3">
          <p className="text-sm text-brand-700/80 dark:text-cream-300/80">
            هيتعمل مستند تسوية جرد ويتعتمد، والأرصدة تتحدث على طول. راجع الأرقام قبل التأكيد.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-bento bg-cream-100 dark:bg-[#1b2a22] p-3">
              <p className="text-[11px] text-brand-700/60 dark:text-cream-300/60">أصناف تم جردها</p>
              <p className="text-lg font-extrabold num">{countedCount} من {rows.length}</p>
            </div>
            <div className="rounded-bento bg-cream-100 dark:bg-[#1b2a22] p-3">
              <p className="text-[11px] text-brand-700/60 dark:text-cream-300/60">أصناف فيها فرق</p>
              <p className="text-lg font-extrabold num">{diffs.length}</p>
            </div>
            <div className="rounded-bento bg-cream-100 dark:bg-[#1b2a22] p-3">
              <p className="text-[11px] text-brand-700/60 dark:text-cream-300/60">زيادة / نقص</p>
              <p className="text-lg font-extrabold num"><span className="text-emerald-700">{increases}</span> / <span className="text-red-600">{decreases}</span></p>
            </div>
            <div className="rounded-bento bg-gold-soft p-3">
              <p className="text-[11px] text-brand-900/70">صافي الفرق</p>
              <p className="text-lg font-extrabold num text-brand-900">{fmtQty(net)}</p>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button className="btn-ghost" onClick={() => setConfirmSave(false)}><X size={18} /> رجوع</button>
            <button className="btn-primary" disabled={busy} onClick={() => save(true)}><CheckCircle2 size={18} /> تأكيد التسوية</button>
          </div>
        </div>
      </Modal>

      {/* تأكيد بدء جرد جديد */}
      <Modal open={confirmNew} onClose={() => setConfirmNew(false)} title="جرد جديد">
        <div className="space-y-3">
          <p className="text-sm text-brand-700/80 dark:text-cream-300/80">
            {countedCount > 0
              ? `في ${countedCount} صنف داخل بأرقام مش متسجلة. لو بدأت جرد جديد هتتمسح. تحب تكمل؟`
              : 'هيبدأ جرد جديد بتاريخ النهارده والأرقام اللي دخلتها تتمسح.'}
          </p>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setConfirmNew(false)}><X size={18} /> رجوع</button>
            <button className="btn-primary" onClick={newCount}><ClipboardCheck size={18} /> ابدأ جرد جديد</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!done} onClose={() => setDone(null)} title="تم حفظ الجرد" wide>
        {done && (
          <div>
            <div className="flex items-center gap-2 mb-3 text-emerald-700 font-bold">
              <ClipboardCheck size={22} /> مستند تسوية جرد رقم {done.doc_no}
            </div>
            <p className="text-sm text-brand-700/70 mb-4">
              الحركة ظهرت في سجل الحركات وكارت الصنف. لو حفظته كمسودة لن يتغير الرصيد حتى تعتمده من شاشة المرتجعات والهالك.
            </p>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setDone(null)}>إغلاق</button>
              <button className="btn-primary" onClick={() => navigate('/returns')}>فتح المستندات</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
