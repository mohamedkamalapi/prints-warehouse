import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Trash2, Search, Save, CheckCircle2, UserPlus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { enqueueDoc, isOffline, isNetworkError } from '../lib/offline'
import { useAuth } from '../context/AuthContext'
import { Field, Modal, useToast } from './ui'
import { cx, fmtQty, num, todayISO } from '../lib/utils'
import type { Doc, DocType, Item, ItemStock, Reason, Section, Supplier } from '../lib/types'

interface LineDraft {
  item_id: string
  code: string
  name: string
  unit: string
  qty: number
  line_kind: 'normal' | 'return'
  counted_qty?: number
  available: number
}

const DECREASES: DocType[] = ['out', 'waste', 'ret_supplier']

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  in: 'وارد (فاتورة)',
  out: 'صادر للإنتاج',
  ret_supplier: 'مرتجع للمورد',
  ret_production: 'مرتجع من الإنتاج',
  waste: 'هالك',
  adjust: 'تسوية جرد',
}

export default function DocumentForm({ open, docType, initial, onClose, onSaved }: {
  open: boolean
  docType: DocType
  initial?: Doc | null
  onClose: () => void
  onSaved: () => void
}) {
  const { profile, can } = useAuth()
  const toast = useToast()
  const [type, setType] = useState<DocType>(docType)
  const [items, setItems] = useState<Item[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [wasteReasons, setWasteReasons] = useState<Reason[]>([])
  const [returnReasons, setReturnReasons] = useState<Reason[]>([])
  const [supplierId, setSupplierId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [workOrder, setWorkOrder] = useState('')
  const [receiver, setReceiver] = useState('')
  const [originalDoc, setOriginalDoc] = useState('')
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [date, setDate] = useState(todayISO())
  const [lines, setLines] = useState<LineDraft[]>([])
  const [search, setSearch] = useState('')
  const [showList, setShowList] = useState(false)
  const [busy, setBusy] = useState(false)
  const [newSupplier, setNewSupplier] = useState<{ open: boolean; name: string; phone: string }>({ open: false, name: '', phone: '' })
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setType(docType)
    setDate(initial?.doc_date || todayISO())
    setSupplierId(initial?.supplier_id || '')
    setSectionId(initial?.section_id || '')
    setWorkOrder(initial?.work_order || '')
    setReceiver(initial?.receiver || '')
    setOriginalDoc(initial?.original_doc_no || '')
    setReason(initial?.reason || '')
    setNotes(initial?.notes || '')
    setSearch('')
    setLines((initial?.document_lines || []).map((l) => ({
      item_id: l.item_id, code: l.items?.code || '', name: l.items?.name || '',
      unit: l.items?.units?.name || '', qty: num(l.qty), line_kind: l.line_kind,
      counted_qty: l.counted_qty ?? undefined, available: 0,
    })))
  }, [open, initial, docType])

  useEffect(() => {
    if (!open) return
    const load = async () => {
      const [it, st, sp, se, wr, rr] = await Promise.all([
        supabase.from('items').select('*, units(name)').eq('is_active', true).order('code'),
        supabase.from('item_stock').select('*'),
        supabase.from('suppliers').select('*').eq('is_active', true).order('name'),
        supabase.from('production_sections').select('*').eq('is_active', true),
        supabase.from('waste_reasons').select('*').eq('is_active', true),
        supabase.from('return_reasons').select('*').eq('is_active', true),
      ])
      setItems((it.data as Item[]) || [])
      const map: Record<string, number> = {}
      for (const s of (st.data as ItemStock[]) || []) map[s.item_id] = num(s.qty)
      setStock(map)
      setSuppliers((sp.data as Supplier[]) || [])
      setSections((se.data as Section[]) || [])
      setWasteReasons((wr.data as Reason[]) || [])
      setReturnReasons((rr.data as Reason[]) || [])
    }
    load()
  }, [open])

  const matches = useMemo(() => {
    const t = search.trim().toLowerCase()
    const base = items.filter((i) => !lines.some((l) => l.item_id === i.id))
    if (!t) return base.slice(0, 8)
    return base.filter((i) => i.code.toLowerCase().includes(t) || i.name.toLowerCase().includes(t) || (i.barcode || '').toLowerCase().includes(t)).slice(0, 12)
  }, [items, search, lines])

  const addItem = (i: Item) => {
    setLines((p) => [...p, {
      item_id: i.id, code: i.code, name: i.name, unit: i.units?.name || '',
      qty: 1, line_kind: 'normal', available: num(stock[i.id]),
    }])
    setSearch('')
    setShowList(false)
    searchRef.current?.focus()
  }

  const setLine = (idx: number, patch: Partial<LineDraft>) => {
    setLines((p) => p.map((l, i) => (i === idx ? { ...l, ...patch } : l)))
  }

  const totalQty = lines.reduce((a, l) => a + num(l.qty), 0)

  const addSupplier = async () => {
    if (!newSupplier.name.trim()) { toast('اسم المورد مطلوب', 'err'); return }
    const { data, error } = await supabase.from('suppliers')
      .insert({ name: newSupplier.name.trim(), phone: newSupplier.phone.trim() || null })
      .select().single()
    if (error) { toast('تعذر إضافة المورد: ' + error.message, 'err'); return }
    setSuppliers((p) => [...p, data as Supplier].sort((a, b) => a.name.localeCompare(b.name)))
    setSupplierId((data as Supplier).id)
    setNewSupplier({ open: false, name: '', phone: '' })
    toast('تم إضافة المورد وحفظه في تابع الموردين')
  }

  const effectiveLines = () => (type === 'adjust' ? lines.filter((l) => num(l.qty) > 0) : lines)

  const validate = (): string | null => {
    if (lines.length === 0) return 'أضف بندًا واحدًا على الأقل'
    if (type === 'adjust' && effectiveLines().length === 0) return 'لا يوجد فرق في الجرد — عدّل الكميات الفعلية'
    if (type === 'in' && !supplierId) return 'اختر المورد'
    if (type === 'ret_supplier' && !supplierId) return 'اختر المورد'
    if (type === 'out' && !sectionId) return 'اختر القسم أو خط الإنتاج'
    for (const l of lines) {
      if (num(l.qty) <= 0) return `الكمية غير صحيحة للصنف ${l.name}`
      if (DECREASES.includes(type) && l.line_kind === 'normal' && num(l.qty) > l.available) {
        return `الرصيد غير كافٍ للصنف ${l.name} (المتاح ${fmtQty(l.available)})`
      }
    }
    return null
  }

  const persist = async (approve: boolean) => {
    const err = validate()
    if (err) { toast(err, 'err'); return }
    setBusy(true)
    try {
      if (initial?.id && initial.status === 'approved') {
        // تعديل على فاتورة معتمدة: بنطبّق فرق الرصيد بس بنفس رقم المستند
        const { error } = await supabase.from('documents').update({
          doc_date: date, supplier_id: supplierId || null, section_id: sectionId || null,
          work_order: workOrder || null, receiver: receiver || null, original_doc_no: originalDoc || null,
          reason: reason || null, notes: notes || null, updated_at: new Date().toISOString(),
        }).eq('id', initial.id)
        if (error) throw error
        const { error: eEdit } = await supabase.rpc('edit_document', {
          p_id: initial.id,
          p_lines: effectiveLines().map((l) => ({ item_id: l.item_id, qty: num(l.qty), line_kind: l.line_kind })),
        })
        if (eEdit) throw eEdit
      } else if (initial?.id) {
        await supabase.from('document_lines').delete().eq('document_id', initial.id)
        const { error } = await supabase.from('documents').update({
          doc_date: date, supplier_id: supplierId || null, section_id: sectionId || null,
          work_order: workOrder || null, receiver: receiver || null, original_doc_no: originalDoc || null,
          reason: reason || null, notes: notes || null, updated_at: new Date().toISOString(),
        }).eq('id', initial.id)
        if (error) throw error
        await supabase.from('document_lines').insert(effectiveLines().map((l, idx) => ({
          document_id: initial.id, item_id: l.item_id, qty: num(l.qty), line_kind: l.line_kind,
          counted_qty: l.counted_qty ?? null, position: idx,
        })))
        if (approve) {
          const { error: e2 } = await supabase.rpc('approve_document', { p_id: initial.id })
          if (e2) throw e2
        }
      } else {
        if (isOffline()) {
          enqueueDoc({
            type, docDate: date, supplierId: supplierId || null, sectionId: sectionId || null,
            workOrder: workOrder || null, receiver: receiver || null, originalDoc: originalDoc || null,
            reason: reason || null, notes: notes || null,
            createdBy: profile?.id || null, createdByName: profile?.full_name || null,
            approve,
            lines: effectiveLines().map((l, idx) => ({
              item_id: l.item_id, qty: num(l.qty), line_kind: l.line_kind,
              counted_qty: l.counted_qty ?? null, position: idx,
            })),
          })
          toast('النت قاطع — الحركة اتسجلت على الجهاز وهتترفع أول ما يرجع')
          onSaved(); onClose(); setBusy(false); return
        }
        const { data: no, error: e1 } = await supabase.rpc('next_doc_no', { p_type: type })
        if (e1) throw e1
        const { data: doc, error: e2 } = await supabase.from('documents').insert({
          doc_type: type, doc_no: no as string, doc_date: date, status: 'draft',
          supplier_id: supplierId || null, section_id: sectionId || null,
          work_order: workOrder || null, receiver: receiver || null, original_doc_no: originalDoc || null,
          reason: reason || null, notes: notes || null,
          created_by: profile?.id || null, created_by_name: profile?.full_name || null,
        }).select().single()
        if (e2) throw e2
        const { error: e3 } = await supabase.from('document_lines').insert(effectiveLines().map((l, idx) => ({
          document_id: (doc as Doc).id, item_id: l.item_id, qty: num(l.qty), line_kind: l.line_kind,
          counted_qty: l.counted_qty ?? null, position: idx,
        })))
        if (e3) throw e3
        if (approve) {
          const { error: e4 } = await supabase.rpc('approve_document', { p_id: (doc as Doc).id })
          if (e4) throw e4
        }
      }
      toast(approve ? 'تم الحفظ والاعتماد' : 'تم حفظ المسودة')
      onSaved()
      onClose()
    } catch (e) {
      if (!initial?.id && isNetworkError(e)) {
        enqueueDoc({
          type, docDate: date, supplierId: supplierId || null, sectionId: sectionId || null,
          workOrder: workOrder || null, receiver: receiver || null, originalDoc: originalDoc || null,
          reason: reason || null, notes: notes || null,
          createdBy: profile?.id || null, createdByName: profile?.full_name || null,
          approve,
          lines: effectiveLines().map((l, idx) => ({
            item_id: l.item_id, qty: num(l.qty), line_kind: l.line_kind,
            counted_qty: l.counted_qty ?? null, position: idx,
          })),
        })
        toast('النت قاطع — الحركة اتسجلت على الجهاز وهتترفع أول ما يرجع')
        onSaved(); onClose(); setBusy(false); return
      }
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message || 'تعذر الحفظ'
      toast(msg, 'err')
    } finally {
      setBusy(false)
    }
  }

  const reasons = type === 'waste' ? wasteReasons : returnReasons
  const canApprove = can('incoming', 'edit') || can('outgoing', 'edit') || can('returns', 'edit') || profile?.role === 'admin'

  return (
    <Modal open={open} onClose={onClose} title={initial ? `تعديل ${initial.doc_no}` : `حركة جديدة — ${DOC_TYPE_LABEL[type]}`} wide>
      <div className="space-y-4">
        {!initial && (docType === 'ret_supplier') && (
          <div className="grid grid-cols-2 gap-2">
            {(['ret_supplier', 'ret_production', 'waste', 'adjust'] as DocType[]).map((t) => (
              <button key={t} onClick={() => setType(t)}
                className={cx('btn !min-h-[44px] text-xs', type === t ? 'bg-brand text-white' : 'bg-white dark:bg-[#1b2a22] text-brand-700')}>
                {DOC_TYPE_LABEL[t]}
              </button>
            ))}
          </div>
        )}

        <div className="grid md:grid-cols-3 gap-3">
          <Field label="التاريخ"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>

          {(type === 'in' || type === 'ret_supplier') && (
            <div className="md:col-span-2">
              <label className="label">المورد *</label>
              <div className="flex gap-2">
                <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">اختر المورد</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}{s.phone ? ` — ${s.phone}` : ''}</option>)}
                </select>
                <button className="btn-ghost whitespace-nowrap" onClick={() => setNewSupplier({ ...newSupplier, open: true })}>
                  <UserPlus size={18} /> مورد جديد
                </button>
              </div>
            </div>
          )}

          {type === 'out' && (
            <>
              <Field label="القسم / خط الإنتاج *">
                <select className="input" value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                  <option value="">اختر القسم</option>
                  {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="رقم أمر التشغيل"><input className="input" value={workOrder} onChange={(e) => setWorkOrder(e.target.value)} placeholder="WO-..." /></Field>
            </>
          )}

          {type === 'ret_production' && (
            <Field label="القسم / خط الإنتاج">
              <select className="input" value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                <option value="">اختر القسم</option>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          )}

          {(type === 'waste' || type === 'ret_supplier' || type === 'ret_production') && (
            <Field label="السبب">
              <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">اختر السبب</option>
                {reasons.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
              </select>
            </Field>
          )}

          {(type === 'ret_supplier' || type === 'ret_production') && (
            <Field label="رقم الفاتورة الأصلية"><input className="input" value={originalDoc} onChange={(e) => setOriginalDoc(e.target.value)} /></Field>
          )}

          {(type === 'out') && (
            <Field label="المستلم"><input className="input" value={receiver} onChange={(e) => setReceiver(e.target.value)} /></Field>
          )}
        </div>

        {/* ===== بنود ===== */}
        <div className="bg-white dark:bg-[#132019] rounded-2xl p-3 border border-cream-300 dark:border-[#1e2f26]">
          <div className="relative">
            <Search size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-brand-700/40" />
            <input ref={searchRef} className="input pr-11" value={search} placeholder="أضف صنفًا بالكود أو الاسم..."
              onFocus={() => setShowList(true)} onChange={(e) => { setSearch(e.target.value); setShowList(true) }} />
            {showList && matches.length > 0 && (
              <div className="absolute z-20 mt-1 w-full bg-white dark:bg-[#182720] rounded-2xl shadow-xl border border-cream-200 dark:border-[#1e2f26] max-h-64 overflow-y-auto">
                {matches.map((i) => (
                  <button key={i.id} onClick={() => addItem(i)} className="w-full text-right px-4 py-3 hover:bg-cream-100 dark:hover:bg-[#1b2a22] flex items-center justify-between gap-2 border-b border-cream-100 dark:border-[#1e2f26] last:border-0">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold truncate">{i.name}</span>
                      <span className="block text-[11px] text-brand-700/50">{i.code}</span>
                    </span>
                    <span className={cx('text-xs font-bold whitespace-nowrap', num(stock[i.id]) <= 0 ? 'text-red-600' : 'text-emerald-700')}>
                      {fmtQty(num(stock[i.id]))} {i.units?.name || ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {lines.length === 0 ? (
            <p className="text-center text-xs text-brand-700/50 py-6">لا توجد بنود — ابحث عن الصنف وأضفه</p>
          ) : (
            <div className="mt-3 space-y-2">
              {lines.map((l, idx) => (
                <div key={l.item_id + idx} className="rounded-2xl bg-cream-100 dark:bg-[#1b2a22] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{l.name}</p>
                      <p className="text-[11px] text-brand-700/50">{l.code} · المتاح: {fmtQty(l.available)} {l.unit}</p>
                    </div>
                    <button onClick={() => setLines((p) => p.filter((_, i) => i !== idx))} className="text-red-500 p-1" aria-label="حذف البند"><Trash2 size={16} /></button>
                  </div>
                  <div className="flex items-end gap-2 mt-2">
                    {type === 'adjust' ? (
                      <>
                        <div className="flex-1">
                          <label className="label">الكمية الفعلية (جرد)</label>
                          <input type="number" className="input" value={l.counted_qty ?? 0}
                            onChange={(e) => {
                              const counted = num(e.target.value)
                              const diff = Math.abs(counted - l.available)
                              setLine(idx, { counted_qty: counted, qty: diff, line_kind: counted >= l.available ? 'normal' : 'return' })
                            }} />
                        </div>
                        <div className="text-xs font-bold pb-3 whitespace-nowrap">
                          الفرق: {l.counted_qty !== undefined && l.counted_qty >= l.available ? '+' : '−'}{fmtQty(l.qty)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex-1">
                          <label className="label">الكمية</label>
                          <input type="number" min={0} className="input" value={l.qty}
                            onChange={(e) => setLine(idx, { qty: num(e.target.value) })} />
                        </div>
                        {type === 'in' && (
                          <div>
                            <label className="label">النوع</label>
                            <select className="input !w-auto" value={l.line_kind}
                              onChange={(e) => setLine(idx, { line_kind: e.target.value as 'normal' | 'return' })}>
                              <option value="normal">وارد</option>
                              <option value="return">بند مرتجع</option>
                            </select>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  {DECREASES.includes(type) && l.line_kind === 'normal' && num(l.qty) > l.available && (
                    <p className="text-[11px] font-bold text-red-600 mt-2">الكمية أكبر من الرصيد المتاح ({fmtQty(l.available)})</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <Field label="ملاحظات"><textarea className="input !min-h-[70px] py-3" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-sm font-bold">إجمالي الكميات: {fmtQty(totalQty)}</p>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={onClose}>إلغاء</button>
            <button className="btn-ghost" onClick={() => persist(false)} disabled={busy}><Save size={18} /> حفظ مسودة</button>
            {canApprove && (
              <button className="btn-primary" onClick={() => persist(true)} disabled={busy}>
                <CheckCircle2 size={18} /> حفظ واعتماد
              </button>
            )}
          </div>
        </div>
      </div>

      <Modal open={newSupplier.open} onClose={() => setNewSupplier({ ...newSupplier, open: false })} title="مورد جديد">
        <div className="space-y-3">
          <Field label="اسم المورد *"><input className="input" value={newSupplier.name} onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })} /></Field>
          <Field label="التليفون"><input className="input" value={newSupplier.phone} onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setNewSupplier({ ...newSupplier, open: false })}>إلغاء</button>
            <button className="btn-primary" onClick={addSupplier}><Plus size={18} /> إضافة</button>
          </div>
        </div>
      </Modal>
    </Modal>
  )
}
