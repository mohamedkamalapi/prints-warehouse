import { useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, Phone, Eye, Power } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useRefreshSignal } from '../lib/useRefresh'
import { useAuth } from '../context/AuthContext'
import { Card, EmptyState, Field, Loading, Modal, PageHeader, SearchBox, useToast } from '../components/ui'
import { cx, fmtDate, fmtQty, num } from '../lib/utils'
import type { Doc, Supplier } from '../lib/types'

export default function Suppliers() {
  const refreshN = useRefreshSignal()
  const { can } = useAuth()
  const toast = useToast()
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [docs, setDocs] = useState<Doc[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [form, setForm] = useState({ name: '', phone: '', notes: '', is_active: true })
  const [detail, setDetail] = useState<Supplier | null>(null)

  const load = async () => {
    setLoading(true)
    const [sp, dc] = await Promise.all([
      supabase.from('suppliers').select('*').order('name'),
      supabase.from('documents').select('*, document_lines(qty)').in('doc_type', ['in', 'ret_supplier']).neq('status', 'draft').limit(3000),
    ])
    setSuppliers((sp.data as Supplier[]) || [])
    setDocs((dc.data as unknown as Doc[]) || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [refreshN])

  const totals = useMemo(() => {
    const m = new Map<string, { inQty: number; retQty: number; invoices: number }>()
    for (const d of docs) {
      if (!d.supplier_id) continue
      const cur = m.get(d.supplier_id) || { inQty: 0, retQty: 0, invoices: 0 }
      const qty = (d.document_lines || []).reduce((a, l) => a + num(l.qty), 0)
      if (d.doc_type === 'in') { cur.inQty += qty; cur.invoices += 1 }
      if (d.doc_type === 'ret_supplier') cur.retQty += qty
      m.set(d.supplier_id, cur)
    }
    return m
  }, [docs])

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return suppliers
      .filter((s) => !t || s.name.toLowerCase().includes(t) || (s.phone || '').includes(t))
      .sort((a, b) => (totals.get(b.id)?.inQty || 0) - (totals.get(a.id)?.inQty || 0))
  }, [suppliers, q, totals])

  const openNew = () => { setEditing(null); setForm({ name: '', phone: '', notes: '', is_active: true }); setOpen(true) }
  const openEdit = (s: Supplier) => { setEditing(s); setForm({ name: s.name, phone: s.phone || '', notes: s.notes || '', is_active: s.is_active }); setOpen(true) }

  const save = async () => {
    if (!form.name.trim()) { toast('اسم المورد مطلوب', 'err'); return }
    const payload = { name: form.name.trim(), phone: form.phone.trim() || null, notes: form.notes.trim() || null, is_active: form.is_active }
    const { error } = editing
      ? await supabase.from('suppliers').update(payload).eq('id', editing.id)
      : await supabase.from('suppliers').insert(payload)
    if (error) { toast('تعذر الحفظ: ' + error.message, 'err'); return }
    toast(editing ? 'تم تعديل المورد' : 'تم إضافة المورد')
    setOpen(false); load()
  }

  const toggleActive = async (s: Supplier) => {
    const { error } = await supabase.from('suppliers').update({ is_active: !s.is_active }).eq('id', s.id)
    if (error) { toast(error.message, 'err'); return }
    toast(s.is_active ? 'تم إيقاف المورد' : 'تم تفعيل المورد')
    load()
  }

  const detailDocs = useMemo(() => {
    if (!detail) return []
    return docs.filter((d) => d.supplier_id === detail.id).sort((a, b) => b.doc_date.localeCompare(a.doc_date))
  }, [detail, docs])

  if (loading) return <Loading />

  return (
    <div>
      <PageHeader title="الموردين" subtitle={`${suppliers.length} مورد — مرتبين حسب أكبر كمية موردة`} actions={
        can('suppliers', 'add') ? <button className="btn-primary" onClick={openNew}><Plus size={18} /> مورد جديد</button> : undefined
      } />

      <Card className="mb-4 no-print">
        <div className="flex flex-col md:flex-row gap-2 md:items-center">
          <SearchBox value={q} onChange={setQ} placeholder="بحث باسم المورد أو التليفون" />
        </div>
      </Card>

      {list.length === 0 ? <Card><EmptyState text="لا يوجد موردون" /></Card> : (
        <div className="grid md:grid-cols-2 gap-3">
          {list.map((s) => {
            const t = totals.get(s.id) || { inQty: 0, retQty: 0, invoices: 0 }
            return (
              <Card key={s.id} className="!p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{s.name}</p>
                    {s.phone && <p className="text-[11px] text-brand-700/50 flex items-center gap-1 mt-0.5"><Phone size={12} /> {s.phone}</p>}
                    <p className="text-[11px] text-brand-700/50 mt-1">{t.invoices} فاتورة · مرتجع {fmtQty(t.retQty)}</p>
                  </div>
                  <div className="text-left shrink-0">
                    <p className="text-lg font-bold text-brand-700 dark:text-gold-soft">{fmtQty(t.inQty)}</p>
                    <p className="text-[10px] text-brand-700/50">إجمالي الكمية الموردة</p>
                  </div>
                </div>
                <div className="flex items-center gap-1 mt-3 justify-end">
                  <span className={cx('chip ml-auto', s.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700')}>
                    {s.is_active ? 'نشط' : 'موقوف'}
                  </span>
                  <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => setDetail(s)} aria-label="كشف الحساب"><Eye size={15} /></button>
                  {can('suppliers', 'edit') && <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => openEdit(s)} aria-label="تعديل"><Pencil size={15} /></button>}
                  {can('suppliers', 'edit') && (
                    <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => toggleActive(s)} aria-label="إيقاف/تفعيل"><Power size={15} /></button>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'تعديل مورد' : 'مورد جديد'}>
        <div className="space-y-3">
          <Field label="اسم المورد *"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="التليفون"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="ملاحظات"><textarea className="input !min-h-[80px] py-3" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="w-5 h-5 accent-[#0F5132]" /> نشط
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button className="btn-ghost" onClick={() => setOpen(false)}>إلغاء</button>
            <button className="btn-primary" onClick={save}>حفظ</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `كشف ${detail.name}` : ''} wide>
        {detail && (
          <div>
            <div className="grid grid-cols-3 gap-2 mb-4">
              <div className="rounded-2xl bg-brand text-white p-3 text-center">
                <p className="text-[11px] opacity-80">إجمالي المورد</p>
                <p className="text-lg font-bold">{fmtQty(totals.get(detail.id)?.inQty || 0)}</p>
              </div>
              <div className="rounded-2xl bg-cream-200 dark:bg-[#1b2a22] p-3 text-center">
                <p className="text-[11px] opacity-70">فواتير</p>
                <p className="text-lg font-bold">{totals.get(detail.id)?.invoices || 0}</p>
              </div>
              <div className="rounded-2xl bg-gold-soft p-3 text-center">
                <p className="text-[11px] text-brand-900/70">مرتجعات</p>
                <p className="text-lg font-bold text-brand-900">{fmtQty(totals.get(detail.id)?.retQty || 0)}</p>
              </div>
            </div>
            {detailDocs.length === 0 ? <EmptyState text="لا توجد حركات لهذا المورد" /> : (
              <table className="tbl">
                <thead><tr><th>المستند</th><th>النوع</th><th>التاريخ</th><th>الكمية</th><th>الحالة</th></tr></thead>
                <tbody>
                  {detailDocs.map((d) => (
                    <tr key={d.id}>
                      <td className="font-mono text-xs">{d.doc_no}</td>
                      <td className="text-xs">{d.doc_type === 'in' ? 'فاتورة وارد' : 'مرتجع للمورد'}</td>
                      <td className="text-xs">{fmtDate(d.doc_date)}</td>
                      <td className="font-bold text-xs">{fmtQty((d.document_lines || []).reduce((a, l) => a + num(l.qty), 0))}</td>
                      <td className="text-xs">{d.status === 'approved' ? 'معتمد' : d.status === 'cancelled' ? 'ملغي' : 'مسودة'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
