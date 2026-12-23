import { useEffect, useMemo, useState } from 'react'
import { clearCache } from '../lib/cache'
import { useNavigate } from 'react-router-dom'
import { ClipboardCheck, Save, CheckCircle2, Printer, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useRefreshSignal } from '../lib/useRefresh'
import { useAuth } from '../context/AuthContext'
import { Card, EmptyState, Field, Loading, Modal, PageHeader, SearchBox, useToast } from '../components/ui'
import { Select } from '../components/Select'
import { printArea } from '../lib/print'
import { cx, fmtQty, num, todayISO } from '../lib/utils'
import type { Category, Doc, Item, ItemStock } from '../lib/types'

interface CountRow { item: Item; system: number; counted: string }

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
        if (term && !(i.name.toLowerCase().includes(term) || i.code.toLowerCase().includes(term))) return false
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

  const save = async (approve: boolean) => {
    if (diffs.length === 0) { toast('لا يوجد فرق — أدخل الكميات الفعلية أولًا', 'err'); return }
    setBusy(true)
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

  if (loading) return <Loading />

  return (
    <div>
      <PageHeader title="جرد المخزون" subtitle="أدخل الكمية الفعلية لكل صنف — الفرق يتحول إلى مستند تسوية" actions={
        <>
          <button className="btn-ghost" onClick={load}><RefreshCw size={18} /> تحديث</button>
          <button className="btn-primary" onClick={() => printArea()}><Printer size={18} /> طباعة</button>
        </>
      } />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="rounded-bento bg-brand text-white p-4">
          <p className="text-[11px] opacity-80">أصناف تم جردها</p>
          <p className="text-2xl font-bold">{countedCount} / {rows.length}</p>
        </div>
        <div className="card !p-4">
          <p className="text-[11px] text-brand-700/60">زيادة</p>
          <p className="text-2xl font-bold text-emerald-700">{increases}</p>
        </div>
        <div className="card !p-4">
          <p className="text-[11px] text-brand-700/60">نقص</p>
          <p className="text-2xl font-bold text-red-600">{decreases}</p>
        </div>
        <div className="rounded-bento bg-gold-soft p-4">
          <p className="text-[11px] text-brand-900/70">صافي الفرق</p>
          <p className="text-2xl font-bold text-brand-900">
            {fmtQty(diffs.reduce((a, x) => a + (x.d as number), 0))}
          </p>
        </div>
      </div>

      <Card className="mb-4 no-print">
        <div className="grid md:grid-cols-3 gap-3">
          <Field label="تاريخ الجرد"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="سبب التسوية"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Field label="ملاحظات"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="اختياري" /></Field>
        </div>
        <div className="flex flex-wrap gap-2 items-center mt-3">
          <SearchBox value={q} onChange={setQ} />
          <Select className="min-w-[160px]" value={cat} onChange={setCat} label="التصنيف"
            options={[{ value: '', label: 'كل التصنيفات' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
          <Select className="min-w-[160px]" value={stockFilter} onChange={(v) => setStockFilter(v as typeof stockFilter)} label="الرصيد"
            options={[
              { value: 'all', label: 'رصيد وبدون رصيد' },
              { value: 'in', label: 'رصيد فقط' },
              { value: 'out', label: 'بدون رصيد فقط' },
            ]} />
          <button onClick={() => setOnlyCounted(!onlyCounted)} className={cx('tab', onlyCounted && 'tab-active')}>
            البنود المجرودة فقط
          </button>
        </div>
      </Card>

      {rows.length === 0 ? <Card><EmptyState text="لا توجد أصناف مطابقة" /></Card> : (
        <Card className="print-area">
          <div className="overflow-x-auto lg:overflow-visible">
            <table className="tbl min-w-[620px] lg:min-w-0">
              <thead>
                <tr><th>الكود</th><th>الصنف</th><th>الوحدة</th><th>رصيد النظام</th><th className="w-[140px]">الكمية الفعلية</th><th>الفرق</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const d = diffOf(r)
                  return (
                    <tr key={r.item.id} className={d ? (d > 0 ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : 'bg-red-50/60 dark:bg-red-950/20') : ''}>
                      <td className="font-mono text-xs">{r.item.code}</td>
                      <td className="text-sm font-semibold max-w-[240px] truncate">{r.item.name}</td>
                      <td className="text-xs">{r.item.units?.name || '—'}</td>
                      <td className="text-xs font-bold">{fmtQty(r.system)}</td>
                      <td>
                        <input type="number" inputMode="numeric" className="input !min-h-[40px] text-center"
                          value={r.counted} placeholder="—"
                          onChange={(e) => setCounts((p) => ({ ...p, [r.item.id]: e.target.value }))} />
                      </td>
                      <td className={cx('text-sm font-bold', d === null ? 'text-brand-700/30' : d > 0 ? 'text-emerald-700' : d < 0 ? 'text-red-600' : 'text-brand-700/40')}>
                        {d === null ? '—' : (d > 0 ? '+' : '') + fmtQty(d)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="mt-4 no-print">
        <div className="card !p-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">عدد الفروق: {diffs.length} — صافي {fmtQty(diffs.reduce((a, x) => a + (x.d as number), 0))}</p>
          <div className="flex gap-2">
            <button className="btn-ghost" disabled={busy || !can('returns', 'add')} onClick={() => save(false)}>
              <Save size={18} /> حفظ مسودة
            </button>
            <button className="btn-primary" disabled={busy || !can('returns', 'add')} onClick={() => save(true)}>
              <CheckCircle2 size={18} /> حفظ واعتماد
            </button>
          </div>
        </div>
      </div>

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
