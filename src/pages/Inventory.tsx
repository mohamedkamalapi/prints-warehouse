import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getXLSX } from '../lib/xlsx'
import { cached, clearCache } from '../lib/cache'
import { Pencil, Plus, Printer, Download, AlertTriangle, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useRefreshSignal } from '../lib/useRefresh'
import { useAuth } from '../context/AuthContext'
import { Card, EmptyState, Field, Loading, Modal, PageHeader, SearchBox, useToast } from '../components/ui'
import { Select } from '../components/Select'
import { NewCategoryButton } from '../components/NewCategory'
import { printArea } from '../lib/print'
import { cx, fmtQty, num } from '../lib/utils'
import type { Category, Item, ItemStock, Unit } from '../lib/types'

export default function Inventory() {
  const refreshN = useRefreshSignal()
  const { can, profile } = useAuth()
  const toast = useToast()
  const [items, setItems] = useState<Item[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [cats, setCats] = useState<Category[]>([])
  const [units, setUnits] = useState<Unit[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [sp] = useSearchParams()
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'out' | 'below'>(
    (sp.get('filter') as 'all' | 'in' | 'out' | 'below') || 'all',
  )
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Item | null>(null)
  const [form, setForm] = useState({ code: '', name: '', barcode: '', category_id: '', unit_id: '', min_qty: '0', notes: '', is_active: true, qty: '' })
  const [confirmDel, setConfirmDel] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pagesLoaded, setPagesLoaded] = useState(1)
  const [total, setTotal] = useState(0)

  const PAGE = 40

  const load = async (pages = 1) => {
    // ما نطفّيش الشاشة على كل حرف: التحميل الكامل لأول مرة بس
    if (items.length === 0) setLoading(true)
    const until = PAGE * pages - 1
    const term = q.trim().replace(/[%,()]/g, '')
    let iq = supabase.from('items').select('*, categories(name), units(name)', { count: 'exact' }).order('code').range(0, until)
    if (term) iq = iq.or(`name.ilike.%${term}%,code.ilike.%${term}%,barcode.ilike.%${term}%`)
    if (cat) iq = iq.eq('category_id', cat)
    const useCache = !term && !cat
    const [it, st, ct, un] = await Promise.all([
      useCache ? Promise.resolve({ data: null, count: 0 }) : iq,
      cached('stock', 120000, async () => (await supabase.from('item_stock').select('*')).data),
      cached('cats', 300000, async () => (await supabase.from('categories').select('*').eq('is_active', true).order('sort_order')).data),
      cached('units', 300000, async () => (await supabase.from('units').select('*').eq('is_active', true).order('name')).data),
    ])
    const map: Record<string, number> = {}
    for (const s of (st as unknown as ItemStock[]) || []) map[s.item_id] = num(s.qty)
    setStock(map)

    /* فلتر الرصيد بيتطبق على كل الأصناف قبل التقسيم لصفحات — عشان العدد يطابق اللي في القايمة */
    const byStock = (i: Item) => {
      const qty = map[i.id] ?? 0
      if (i.is_active === false) return false
      if (stockFilter === 'in') return qty > 0
      if (stockFilter === 'out') return qty <= 0
      if (stockFilter === 'below') return num(i.min_qty) > 0 && qty <= num(i.min_qty)
      return true
    }

    // من غير بحث/تصنيف: بناخد من الكاش المحمّل بعد الدخول (فوري)، وإلا بنسأل السيرفر
    let rows = ((it.data as Item[]) || []).filter(byStock)
    let count = it.count ?? rows.length
    const all = (await cached('items', 120000, async () => (await supabase.from('items').select('*, categories(name), units(name)').order('code')).data)) as Item[] | null
    if (all && all.length) {
      // البحث والفلترة على الجهاز — من غير أي طلب للسيرفر مع كل حرف
      let list = all
      if (term) {
        const t = term.toLowerCase()
        list = list.filter((i) => (i.name || '').toLowerCase().includes(t) || (i.code || '').toLowerCase().includes(t) || (i.barcode || '').toLowerCase().includes(t))
      }
      if (cat) list = list.filter((i) => i.category_id === cat)
      list = list.filter(byStock)
      rows = list.slice(0, until + 1)
      count = list.length
    }
    setItems(rows)
    setTotal(count)
    setCats((ct as unknown as Category[]) || [])
    setUnits((un as unknown as Unit[]) || [])
    setLoading(false)
  }

  const firstRun = useRef(true)
  useEffect(() => {
    // أول تحميل فورًا (من الكاش)، والتأخير البسيط للبحث بس
    const delay = firstRun.current ? 0 : 250
    firstRun.current = false
    const t = setTimeout(() => { setPagesLoaded(1); load(1) }, delay)
    return () => clearTimeout(t)
  }, [q, cat, stockFilter, refreshN])

  /* الفلترة (بحث/تصنيف/رصيد) بقت جوه التحميل — هنا بس نعرض اللي اتحمّل */
  const filtered = useMemo(() => items, [items])

  /* كود الصنف بيتولد تلقائي — مفيش داعي المستخدم يكتبه */
  const genItemCode = async () => {
    const { data } = await supabase.from('items').select('code').order('code', { ascending: false }).limit(50)
    const max = ((data as { code: string }[]) || []).reduce((a, r) => {
      const m = /^P-(\d+)$/.exec(r.code || '')
      return m ? Math.max(a, Number(m[1])) : a
    }, 1000)
    return `P-${max + 1}`
  }

  const openNew = () => {
    setEditing(null)
    setForm({ code: '', name: '', barcode: '', category_id: cats[0]?.id || '', unit_id: units[0]?.id || '', min_qty: '0', notes: '', is_active: true, qty: '' })
    setOpen(true)
    genItemCode().then((c) => setForm((f) => (f.code ? f : { ...f, code: c })))
  }

  const openEdit = (i: Item) => {
    setEditing(i)
    setForm({
      code: i.code, name: i.name, barcode: i.barcode || '', category_id: i.category_id || '', unit_id: i.unit_id || '',
      min_qty: String(i.min_qty ?? 0), notes: i.notes || '', is_active: i.is_active,
      qty: String(num(stock[i.id])),
    })
    setOpen(true)
  }

  const save = async () => {
    if (!form.name.trim()) { toast('اكتب اسم الصنف الأول', 'err'); return }
    setSaving(true)
    const payload = {
      code: form.code.trim() || await genItemCode(), name: form.name.trim(), barcode: form.barcode.trim() || null,
      category_id: form.category_id || null, unit_id: form.unit_id || null,
      min_qty: num(form.min_qty), notes: form.notes || null, is_active: form.is_active,
    }
    let res = editing
      ? await supabase.from('items').update(payload).eq('id', editing.id)
      : await supabase.from('items').insert(payload)
    // الكود اللي كان ظاهر ممكن يكون قديم لو حد ضاف صنف في نفس الوقت — نجرب كود جديد مرة واحدة
    if (res.error && !editing && res.error.message.includes('duplicate')) {
      payload.code = await genItemCode()
      res = await supabase.from('items').insert(payload)
    }
    const { error } = res
    if (error) { setSaving(false); toast(error.message.includes('duplicate') ? 'الكود مستخدم بالفعل — جرّب تاني' : 'تعذر الحفظ: ' + error.message, 'err'); return }
    if (editing && form.qty !== '' && Number(form.qty) !== num(stock[editing.id])) {
      const { error: qErr } = await supabase.rpc('set_item_qty', { p_id: editing.id, p_qty: Number(form.qty) })
      if (qErr) { setSaving(false); toast('تم حفظ البيانات لكن تعذر تعديل الرصيد: ' + qErr.message, 'err'); load(); return }
    }
    setSaving(false)
    toast(editing ? 'تم تعديل الصنف' : 'تم إضافة الصنف')
    clearCache()
    setOpen(false)
    load()
  }

  const doDelete = async () => {
    if (!editing) return
    setDeleting(true)
    const { error } = await supabase.rpc('delete_item', { p_id: editing.id })
    setDeleting(false)
    if (error) { toast('تعذر الحذف: ' + error.message, 'err'); return }
    toast('تم حذف الصنف')
    clearCache()
    setConfirmDel(false); setOpen(false); load()
  }

  const exportExcel = async () => {
    const XLSX = await getXLSX()
    const rows = filtered.map((i) => ({
      'الكود': i.code, 'الباركود': i.barcode || '', 'الصنف': i.name, 'التصنيف': i.categories?.name || '', 'الوحدة': i.units?.name || '',
      'الرصيد': num(stock[i.id]), 'حد الطلب': num(i.min_qty), 'الحالة': i.is_active ? 'نشط' : 'موقوف',
    }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'المخزون')
    XLSX.writeFile(wb, `المخزون-${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  if (loading && items.length === 0) return <Loading />

  return (
    <div className="flex flex-col h-[calc(100dvh-176px)] lg:h-[calc(100dvh-136px)]">
      <div className="shrink-0 space-y-3 pb-3 no-print">
      <PageHeader title="المخزون" subtitle={`${total} صنف`} actions={
        <>
          {can('inventory', 'export') && <button className="btn-primary" onClick={() => printArea()}><Printer size={18} /> طباعة</button>}
          {can('inventory', 'export') && <button className="btn bg-brand-600 text-white hover:bg-brand-700" onClick={exportExcel}><Download size={18} /> Excel</button>}
          {can('inventory', 'add') && <button className="btn-primary" onClick={openNew}><Plus size={18} /> صنف جديد</button>}
        </>
      } />

      <Card className="!mb-0 no-print">
        <div className="flex flex-wrap gap-2 items-center">
          <SearchBox value={q} onChange={setQ} />
          <Select className="min-w-[160px]" value={cat} onChange={setCat} label="التصنيف"
            options={[{ value: '', label: 'كل التصنيفات' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
          <Select className="min-w-[160px]" value={stockFilter} onChange={(v) => setStockFilter(v as typeof stockFilter)} label="الرصيد"
            options={[
              { value: 'all', label: 'كل الأصناف' },
              { value: 'in', label: 'فيها رصيد' },
              { value: 'out', label: 'بدون رصيد' },
              { value: 'below', label: 'تحت حد الطلب' },
            ]} />
        </div>
      </Card>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
      {filtered.length === 0 ? <Card><EmptyState text="لا توجد أصناف مطابقة" sub="جرّب تغيير البحث أو الفلتر" /></Card> : (
        <>
          <Card className="hidden xl:block print-area">
            <table className="tbl">
                <thead>
                  <tr><th>الكود</th><th>الباركود</th><th>الصنف</th><th>التصنيف</th><th>الوحدة</th><th>الرصيد</th><th>حد الطلب</th><th>الحالة</th><th className="no-print"></th></tr>
                </thead>
                <tbody>
                  {filtered.map((i) => {
                    const qty = num(stock[i.id])
                    const low = qty <= num(i.min_qty)
                    return (
                      <tr key={i.id}>
                        <td className="font-mono text-xs">{i.code}</td>
                        <td className="whitespace-nowrap">
                          <span className="inline-block rounded-md bg-brand-50 dark:bg-[#1b2a22] px-2 py-0.5 text-[12px] font-bold num text-brand-700 dark:text-emerald-300">{i.barcode || '—'}</span>
                        </td>
                        <td className="font-semibold max-w-[220px] truncate">{i.name}</td>
                        <td>
                          <span className="inline-block rounded-md bg-cream-200 px-2 py-0.5 text-[12px] font-bold text-brand-700 dark:bg-[#24382c] dark:text-cream-200">{i.categories?.name || '—'}</span>
                        </td>
                        <td className="text-xs text-brand-700/70 dark:text-cream-300/70">{i.units?.name || '—'}</td>
                        <td>
                          <span className={cx('inline-block min-w-[86px] rounded-xl border px-2.5 py-0.5 text-[14px] font-extrabold num',
                            qty <= 0
                              ? 'border-red-300 bg-red-100 text-red-800'
                              : low
                                ? 'border-amber-300 bg-amber-100 text-amber-900'
                                : 'border-emerald-300 bg-emerald-100 text-emerald-900')}>
                            {fmtQty(qty)}
                          </span>
                          {low && qty > 0 && <AlertTriangle size={14} className="inline mr-1 text-amber-500" />}
                        </td>
                        <td className="text-xs text-brand-700/60">{fmtQty(i.min_qty)}</td>
                        <td><span className={cx('chip', i.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700')}>{i.is_active ? 'نشط' : 'موقوف'}</span></td>
                        <td className="no-print">
                          {can('inventory', 'edit') && (
                            <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => openEdit(i)} aria-label="تعديل"><Pencil size={15} /></button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
            </table>
          </Card>

          <div className="xl:hidden space-y-2">
            {filtered.map((i) => {
              const qty = num(stock[i.id])
              const low = qty <= num(i.min_qty)
              return (
                <div key={i.id} className="card !p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-sm truncate">{i.name}</p>
                      <p className="text-[11px] text-brand-700/50 mt-0.5">{i.code}{i.barcode ? ' · ' + i.barcode : ''} · {i.categories?.name || 'بدون تصنيف'}</p>
                    </div>
                    <div className="text-left shrink-0">
                      <p className={cx('text-xl font-bold', qty <= 0 ? 'text-red-600' : low ? 'text-amber-600' : 'text-brand-800 dark:text-cream-100')}>{fmtQty(qty)}</p>
                      <p className="text-[10px] text-brand-700/50">{i.units?.name || ''}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-[11px] text-brand-700/50">حد الطلب: {fmtQty(i.min_qty)}</span>
                    {can('inventory', 'edit') && (
                      <button className="btn-ghost !min-h-[36px] !px-3 text-xs" onClick={() => openEdit(i)}><Pencil size={14} /> تعديل</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          {items.length < total && (
            <div className="text-center pt-4 pb-2">
              <button className="btn-primary" onClick={() => { const n = pagesLoaded + 1; setPagesLoaded(n); load(n) }}>
                عرض المزيد ({total - items.length} صنف متبقي)
              </button>
            </div>
          )}
        </>
      )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'تعديل صنف' : 'صنف جديد'}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="كود الصنف (بيتولد تلقائي)">
              <input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="بيتولد لوحده" />
              <p className="text-[11px] text-brand-700/60 mt-1">مش لازم تكتبه — النظام بيولّده. ده كود داخلي مش الباركود</p>
            </Field>
            <Field label="الباركود (اختياري)">
              <input className="input font-mono" inputMode="numeric" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="6221234567890" />
              <p className="text-[11px] text-brand-700/60 mt-1">الرقم المطبوع على العلبة — تكتبه أو تمسحه بالسكانر</p>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="الوحدة">
              <select className="input" value={form.unit_id} onChange={(e) => setForm({ ...form, unit_id: e.target.value })}>
                <option value="">—</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="اسم الصنف *"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          {editing && (
            <Field label="الرصيد (الكمية الفعلية)">
              <input type="number" className="input font-bold" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
              <p className="text-[11px] text-brand-700/50 mt-1">أي تغيير هنا يتسجل كمستند تسوية باسمك في سجل الحركات.</p>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="التصنيف">
              <select className="input" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                <option value="">—</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="حد الطلب"><input type="number" className="input" value={form.min_qty} onChange={(e) => setForm({ ...form, min_qty: e.target.value })} /></Field>
          </div>
          <NewCategoryButton cats={cats} onError={(m) => toast('تعذر إضافة الفئة: ' + m, 'err')}
            onAdded={(c) => { setCats((prev) => [...prev, c]); setForm((f) => ({ ...f, category_id: c.id })); toast('تمت إضافة الفئة: ' + c.name) }} />
          <Field label="ملاحظات"><textarea className="input !min-h-[80px] py-3" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="w-5 h-5 accent-[#0F5132]" />
            الصنف نشط
          </label>
          <div className="flex gap-2 justify-between pt-2">
            <div>
              {editing && profile?.role === 'admin' && (
                <button className="btn bg-red-600 text-white hover:bg-red-700" onClick={() => setConfirmDel(true)}>
                  <Trash2 size={16} /> حذف الصنف
                </button>
              )}
            </div>
            <div className="flex gap-2">
            <button className="btn-ghost" onClick={() => setOpen(false)}>إلغاء</button>
            <button className="btn-primary" onClick={save} disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ'}</button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal open={confirmDel} onClose={() => setConfirmDel(false)} title="تأكيد حذف الصنف">
        <div className="space-y-4">
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4">
            <p className="font-bold text-red-800">حذف «{editing?.name}» نهائيًا؟</p>
            <p className="text-sm text-red-700 mt-1">
              الكود {editing?.code} — الرصيد الحالي {fmtQty(num(stock[editing?.id || '']))} {editing?.units?.name || ''}
            </p>
          </div>
          <p className="text-sm font-semibold text-brand-800">الحذف نهائي ولا يمكن التراجع عنه: الصنف وكل حركاته وسطوره هتتشال من النظام. العملية تتسجل في سجل النشاط باسمك.</p>
          <div className="flex gap-2 justify-end">
            <button className="btn-ghost" onClick={() => setConfirmDel(false)}>تراجع</button>
            <button className="btn bg-red-600 text-white hover:bg-red-700" disabled={deleting} onClick={doDelete}>
              {deleting ? 'جارٍ الحذف...' : 'نعم، احذف الصنف'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
