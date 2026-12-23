import { useEffect, useMemo, useState } from 'react'
import { cached, clearCache } from '../lib/cache'
import { getXLSX } from '../lib/xlsx'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Plus, Printer, Download, CheckCircle2, XCircle, Eye, Pencil } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useRefreshSignal } from '../lib/useRefresh'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { Card, EmptyState, Loading, Modal, PageHeader, SearchBox, useToast } from '../components/ui'
import DocumentForm, { DOC_TYPE_LABEL } from '../components/DocumentForm'
import { Select } from '../components/Select'
import { printArea } from '../lib/print'
import { printDocSheet } from '../lib/printDoc'
import { cx, DOC_LABEL, fmtDate, fmtDateTime, fmtQty, num, STATUS_CLASS, STATUS_LABEL, todayISO, daysAgoISO } from '../lib/utils'
import type { Doc, DocType, Screen } from '../lib/types'

interface Props { docTypes: DocType[]; title: string; subtitle: string; screen: Screen }

export default function DocsPage({ docTypes, title, subtitle, screen }: Props) {
  const refreshN = useRefreshSignal()
  const { can, profile } = useAuth()
  const navigate = useNavigate()
  const { settings } = useSettings()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [docs, setDocs] = useState<Doc[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState(daysAgoISO(60))
  const [to, setTo] = useState(todayISO())
  const [formOpen, setFormOpen] = useState(false)
  const [formType, setFormType] = useState<DocType>(docTypes[0])
  const [editing, setEditing] = useState<Doc | null>(null)
  const [viewing, setViewing] = useState<Doc | null>(null)
  const [confirmCancel, setConfirmCancel] = useState<Doc | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [pagesLoaded, setPagesLoaded] = useState(1)
  const [total, setTotal] = useState(0)

  const PAGE = 30

  const load = async (pages = 1) => {
    if (docs.length === 0) setLoading(true)
    // الكاش المحمّل بعد الدخول بيغطي المستندات — بنفلتر منه فورًا، ولو مش موجود بنسأل السيرفر
    const all = (await cached('docs', 120000, async () => (await supabase.from('documents')
      .select('*, suppliers(name), production_sections(name), document_lines(*, items(code,name,units(name)))')
      .order('doc_date', { ascending: false }).order('created_at', { ascending: false }).limit(300)).data)) as unknown as Doc[] | null
    let rows: Doc[]
    let count: number
    if (all) {
      const inRange = all.filter((d) => docTypes.includes(d.doc_type) && d.doc_date >= from && d.doc_date <= to)
      count = inRange.length
      rows = inRange.slice(0, PAGE * pages)
    } else {
      const { data, error, count: c } = await supabase.from('documents')
        .select('*, suppliers(name), production_sections(name), document_lines(*, items(code,name,units(name)))', { count: 'exact' })
        .in('doc_type', docTypes)
        .gte('doc_date', from).lte('doc_date', to)
        .order('doc_date', { ascending: false }).order('created_at', { ascending: false })
        .range(0, PAGE * pages - 1)
      if (error) toast(error.message, 'err')
      rows = (data as unknown as Doc[]) || []
      count = c ?? rows.length
    }
    setDocs(rows)
    setTotal(count)
    setLoading(false)
  }

  useEffect(() => { setPagesLoaded(1); load(1) }, [from, to, docTypes.join(','), refreshN])

  // فتح مستند على طول من لينك (زي ما الحركات في لوحة التحكم بتفتح المستند)
  useEffect(() => {
    const id = params.get('doc')
    if (!id) return
    const found = docs.find((d) => d.id === id)
    if (found) { setViewing(found); params.delete('doc'); setParams(params, { replace: true }); return }
    ;(async () => {
      const { data } = await supabase.from('documents')
        .select('*, suppliers(name), production_sections(name), document_lines(*, items(code,name,barcode,units(name)))')
        .eq('id', id).single()
      if (data) setViewing(data as unknown as Doc)
      params.delete('doc'); setParams(params, { replace: true })
    })()
  }, [params, docs])

  useEffect(() => {
    if (params.get('new') === '1' && can(docTypes[0] === 'in' ? 'incoming' : docTypes[0] === 'out' ? 'outgoing' : 'returns', 'add')) {
      setFormType(docTypes[0]); setEditing(null); setFormOpen(true)
      params.delete('new'); setParams(params, { replace: true })
    }
  }, [params])

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    return docs.filter((d) => {
      if (status && d.status !== status) return false
      if (!t) return true
      return d.doc_no.toLowerCase().includes(t)
        || (d.suppliers?.name || '').toLowerCase().includes(t)
        || (d.reason || '').toLowerCase().includes(t)
        || (d.work_order || '').toLowerCase().includes(t)
    })
  }, [docs, q, status])

  const totalOf = (d: Doc) => (d.document_lines || []).reduce((a, l) => a + num(l.qty), 0)

  const approve = async (d: Doc) => {
    const { error } = await supabase.rpc('approve_document', { p_id: d.id })
    if (error) { toast(error.message, 'err'); return }
    toast('تم اعتماد المستند وتحديث الأرصدة')
    clearCache()
    load()
  }

  const doCancel = async () => {
    if (!confirmCancel) return
    const { error } = await supabase.rpc('cancel_document', { p_id: confirmCancel.id, p_reason: cancelReason || null })
    if (error) { toast(error.message, 'err'); return }
    toast('تم إلغاء المستند بحركة عكسية')
    setConfirmCancel(null); setCancelReason('')
    clearCache()
    load()
  }

  const exportExcel = async () => {
    const XLSX = await getXLSX()
    const rows = filtered.map((d) => ({
      'رقم المستند': d.doc_no, 'النوع': DOC_LABEL[d.doc_type], 'التاريخ': d.doc_date,
      'الجهة': d.suppliers?.name || d.production_sections?.name || d.reason || '—',
      'إجمالي الكمية': totalOf(d), 'الحالة': STATUS_LABEL[d.status], 'أنشأه': d.created_by_name || '',
    }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), title)
    XLSX.writeFile(wb, `${title}-${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  const openNew = () => { setEditing(null); setFormType(docTypes[0]); setFormOpen(true) }

  if (loading && docs.length === 0) return <Loading />

  return (
    <div>
      <PageHeader title={title} subtitle={`${subtitle} · ${total}`} actions={
        <>
          {can(screen, 'export') && <button className="btn bg-brand-600 text-white hover:bg-brand-700" onClick={exportExcel}><Download size={18} /> Excel</button>}
          {can(screen, 'add') && (docTypes.length === 1 && (docTypes[0] === 'out' || docTypes[0] === 'in')
            ? <button className="btn-primary" onClick={() => navigate(docTypes[0] === 'in' ? '/incoming/new' : '/outgoing/new')}><Plus size={18} /> {docTypes[0] === 'in' ? 'وارد جديد' : 'صادر جديد'}</button>
            : <button className="btn-primary" onClick={openNew}><Plus size={18} /> حركة جديدة</button>)}
        </>
      } />

      <Card className="mb-4 no-print">
        <div className="flex flex-wrap gap-2 items-center">
          <SearchBox value={q} onChange={setQ} placeholder="بحث برقم المستند أو الجهة" />
          <Select className="min-w-[150px]" value={status} onChange={setStatus} label="الحالة" options={[
            { value: '', label: 'كل الحالات' },
            { value: 'draft', label: 'مسودة' },
            { value: 'approved', label: 'معتمد' },
            { value: 'cancelled', label: 'ملغي' },
          ]} />
          <input type="date" className="input !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" className="input !w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </Card>

      {filtered.length === 0 ? <Card><EmptyState text="لا توجد مستندات في الفترة" sub={`اضغط «${docTypes.length === 1 && docTypes[0] === 'in' ? 'وارد جديد' : docTypes.length === 1 && docTypes[0] === 'out' ? 'صادر جديد' : 'حركة جديدة'}» للتسجيل`} /></Card> : (
        <>
          <Card className="hidden lg:block">
            <table className="tbl">
                <thead><tr><th>المستند</th><th>النوع</th><th>التاريخ</th><th>الجهة</th><th>الكمية</th><th>الحالة</th><th></th></tr></thead>
                <tbody>
                  {filtered.map((d) => (
                    <tr key={d.id}>
                      <td className="font-mono text-xs font-bold">
                        {d.doc_no}
                        {(d as unknown as { notes?: string | null }).notes && (
                          <span className="mt-1 inline-block max-w-[190px] truncate rounded-md bg-gold-soft px-1.5 py-0.5 text-[11px] font-bold text-brand-900" title={(d as unknown as { notes?: string }).notes || ''}>
                            💬 {(d as unknown as { notes?: string }).notes}
                          </span>
                        )}
                      </td>
                      <td className="text-xs">{DOC_LABEL[d.doc_type]}</td>
                      <td className="text-xs whitespace-nowrap">{fmtDate(d.doc_date)}</td>
                      <td className="text-xs max-w-[200px] truncate">{d.suppliers?.name || d.production_sections?.name || d.reason || '—'}</td>
                      <td className="font-bold text-xs">{fmtQty(totalOf(d))}</td>
                      <td><span className={cx('chip', STATUS_CLASS[d.status])}>{STATUS_LABEL[d.status]}</span></td>
                      <td>
                        <div className="flex gap-1 justify-end">
                          <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => setViewing(d)} aria-label="عرض"><Eye size={15} /></button>
                          {d.status !== 'cancelled' && can(screen, 'edit') && (
                            <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => { setEditing(d); setFormType(d.doc_type); setFormOpen(true) }} aria-label="تعديل على الفاتورة" title="تعديل على الفاتورة"><Pencil size={15} /></button>
                          )}
                          {d.status === 'draft' && can(screen, 'edit') && (
                            <button className="btn-ghost !min-h-[36px] !px-2.5 text-emerald-700" onClick={() => approve(d)} aria-label="اعتماد"><CheckCircle2 size={15} /></button>
                          )}
                          {d.status !== 'cancelled' && can(screen, 'cancel') && (
                            <button className="btn-ghost !min-h-[36px] !px-2.5 text-red-600" onClick={() => setConfirmCancel(d)} aria-label="إلغاء"><XCircle size={15} /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </Card>

          <div className="lg:hidden space-y-2">
            {filtered.map((d) => (
              <div key={d.id} className="card !p-4" onClick={() => setViewing(d)}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm">{d.doc_no}</p>
                    <p className="text-[11px] text-brand-700/50 mt-0.5">{DOC_LABEL[d.doc_type]} · {fmtDate(d.doc_date)}</p>
                    <p className="text-[11px] text-brand-700/60 truncate mt-1">{d.suppliers?.name || d.production_sections?.name || d.reason || '—'}</p>
                    {(d as unknown as { notes?: string | null }).notes && (
                      <p className="text-[11px] text-brand-700/70 truncate mt-0.5">💬 {(d as unknown as { notes?: string }).notes}</p>
                    )}
                  </div>
                  <div className="text-left shrink-0">
                    <span className={cx('chip', STATUS_CLASS[d.status])}>{STATUS_LABEL[d.status]}</span>
                    <p className="text-sm font-bold mt-1">{fmtQty(totalOf(d))}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {docs.length < total && (
            <div className="text-center pt-4 pb-2">
              <button className="btn-primary" onClick={() => { const n = pagesLoaded + 1; setPagesLoaded(n); load(n) }}>
                عرض المزيد ({total - docs.length} مستند متبقي)
              </button>
            </div>
          )}
        </>
      )}

      <DocumentForm open={formOpen} docType={formType} initial={editing}
        onClose={() => { setFormOpen(false); setEditing(null) }} onSaved={() => { clearCache(); load() }} />

      {/* ===== عرض المستند ===== */}
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `مستند ${viewing.doc_no}` : ''} wide>
        {viewing && (
          <div>
            <div className="flex flex-wrap gap-2 justify-end mb-4 no-print">
              <button className="btn-primary" onClick={() => printDocSheet(viewing, { company: settings?.company_name || 'جلاسبي فارما', user: profile?.full_name || '', role: '', logo: settings?.logo_url || null })}><Printer size={18} /> طباعة</button>
              {viewing.status === 'draft' && can(screen, 'edit') && (
                <button className="btn-primary" onClick={() => { approve(viewing); setViewing(null) }}><CheckCircle2 size={18} /> اعتماد</button>
              )}
              {viewing.status !== 'cancelled' && can(screen, 'cancel') && (
                <button className="btn-danger" onClick={() => { setConfirmCancel(viewing); setViewing(null) }}><XCircle size={18} /> إلغاء المستند</button>
              )}
            </div>

            <div className="bg-white dark:bg-[#132019] rounded-2xl p-5 print-area">
              <div className="flex items-start justify-between border-b border-cream-300 dark:border-[#1e2f26] pb-4 mb-4">
                <div>
                  <h2 className="font-bold text-lg text-brand-800 dark:text-cream-100">{settings?.company_name || 'جلاسبي فارما'}</h2>
                  <p className="text-xs text-brand-700/60 mt-1">نظام مخزن المطبوعات</p>
                  {settings?.phone && <p className="text-xs text-brand-700/60">{settings.phone}</p>}
                </div>
                {settings?.logo_url && <img src={settings.logo_url} alt="logo" className="w-16 h-16 object-contain" />}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 text-xs">
                <div><p className="text-brand-700/50">رقم المستند</p><p className="font-bold text-sm">{viewing.doc_no}</p></div>
                <div><p className="text-brand-700/50">النوع</p><p className="font-bold text-sm">{DOC_LABEL[viewing.doc_type]}</p></div>
                <div><p className="text-brand-700/50">التاريخ</p><p className="font-bold text-sm">{fmtDate(viewing.doc_date)}</p></div>
                <div><p className="text-brand-700/50">الحالة</p><p className="font-bold text-sm">{STATUS_LABEL[viewing.status]}</p></div>
                {viewing.suppliers?.name && <div><p className="text-brand-700/50">المورد</p><p className="font-bold text-sm">{viewing.suppliers.name}</p></div>}
                {viewing.production_sections?.name && <div><p className="text-brand-700/50">القسم</p><p className="font-bold text-sm">{viewing.production_sections.name}</p></div>}
                {viewing.work_order && <div><p className="text-brand-700/50">أمر التشغيل</p><p className="font-bold text-sm">{viewing.work_order}</p></div>}
                {viewing.receiver && <div><p className="text-brand-700/50">المستلم</p><p className="font-bold text-sm">{viewing.receiver}</p></div>}
                {viewing.reason && <div><p className="text-brand-700/50">السبب</p><p className="font-bold text-sm">{viewing.reason}</p></div>}
                {viewing.original_doc_no && <div><p className="text-brand-700/50">الفاتورة الأصلية</p><p className="font-bold text-sm">{viewing.original_doc_no}</p></div>}
              </div>

              <div className={cx('mb-4 rounded-2xl border p-3',
                viewing.notes ? 'border-gold bg-gold-soft' : 'border-dashed border-cream-300 dark:border-[#24382c] bg-cream-50 dark:bg-[#132019]')}>
                <p className="text-[11px] font-bold text-brand-900/70">تعليق على المستند</p>
                <p className={cx('mt-1 text-sm font-semibold', viewing.notes ? 'text-brand-900' : 'text-brand-700/40')}>
                  {viewing.notes || 'مفيش تعليق على المستند ده'}
                </p>
              </div>

              <table className="tbl">
                <thead><tr><th>#</th><th>الكود</th><th>الصنف</th><th>الكمية</th><th>الوحدة</th><th>ملاحظة</th></tr></thead>
                <tbody>
                  {(viewing.document_lines || []).map((l, i) => (
                    <tr key={l.id || i}>
                      <td className="text-xs">{i + 1}</td>
                      <td className="font-mono text-xs">{l.items?.code}</td>
                      <td className="text-sm font-semibold">{l.items?.name}</td>
                      <td className="font-bold">{fmtQty(l.qty)}</td>
                      <td className="text-xs">{l.items?.units?.name || ''}</td>
                      <td className="text-xs">{l.line_kind === 'return' ? 'بند مرتجع' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-between mt-4 text-xs text-brand-700/60">
                <span>أنشأه: {viewing.created_by_name || '—'}</span>
                <span>اعتمده: {viewing.approved_by_name || '—'} {viewing.approved_at ? fmtDateTime(viewing.approved_at) : ''}</span>
              </div>
              {viewing.status === 'cancelled' && (
                <p className="mt-2 text-xs font-bold text-red-600">ملغي — {viewing.cancel_reason || ''} ({viewing.cancelled_by_name || ''})</p>
              )}
              {viewing.notes && <p className="mt-2 text-xs text-brand-700/70">ملاحظات: {viewing.notes}</p>}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!confirmCancel} onClose={() => { setConfirmCancel(null); setCancelReason('') }} title="إلغاء المستند">
        <p className="text-sm leading-7 mb-3">
          سيتم إلغاء <span className="font-bold">{confirmCancel?.doc_no}</span> بحركة عكسية ولن يُحذف السجل.
        </p>
        <label className="label">سبب الإلغاء (اختياري)</label>
        <input className="input mb-4" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => { setConfirmCancel(null); setCancelReason('') }}>رجوع</button>
          <button className="btn-danger" onClick={doCancel}>تأكيد الإلغاء</button>
        </div>
      </Modal>
    </div>
  )
}
