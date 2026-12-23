import { useEffect, useMemo, useState } from 'react'
import { cached } from '../lib/cache'
import { getXLSX } from '../lib/xlsx'
import { Download, Printer } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useRefreshSignal } from '../lib/useRefresh'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { Card, EmptyState, Loading, PageHeader, SearchBox, useToast } from '../components/ui'
import { Select } from '../components/Select'
import { printArea } from '../lib/print'
import { cx, daysAgoISO, DOC_LABEL, fmtDate, fmtDateTime, fmtQty, num, todayISO } from '../lib/utils'
import type { Category, Doc, Item, ItemStock, Movement, Supplier } from '../lib/types'

type Tab = 'balances' | 'movement' | 'shortage' | 'suppliers' | 'waste' | 'itemcard'

const TABS: { key: Tab; label: string }[] = [
  { key: 'balances', label: 'أرصدة حالية' },
  { key: 'movement', label: 'حركة بالفترة' },
  { key: 'shortage', label: 'نواقص المخزن' },
  { key: 'suppliers', label: 'تقرير موردين' },
  { key: 'waste', label: 'هالك ومرتجعات' },
  { key: 'itemcard', label: 'كارت الصنف' },
]

export default function Reports() {
  const refreshN = useRefreshSignal()
  const { can } = useAuth()
  const { settings } = useSettings()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('balances')
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<Item[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [cats, setCats] = useState<Category[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [movs, setMovs] = useState<Movement[]>([])
  const [docs, setDocs] = useState<Doc[]>([])
  const [from, setFrom] = useState(daysAgoISO(30))
  const [to, setTo] = useState(todayISO())
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'out'>('all')
  const [itemId, setItemId] = useState('')

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      const [it, st, ct, sp, mv, dc] = await Promise.all([
        cached('items', 120000, async () => (await supabase.from('items').select('*, categories(name), units(name)').order('code')).data),
        cached('stock', 120000, async () => (await supabase.from('item_stock').select('*')).data),
        cached('cats', 300000, async () => (await supabase.from('categories').select('*').order('sort_order')).data),
        cached('suppliers', 300000, async () => (await supabase.from('suppliers').select('*').order('name')).data),
        cached('movs', 120000, async () => (await supabase.from('stock_movements').select('*, items(code,name)').order('created_at', { ascending: false }).limit(300)).data),
        cached('docs', 120000, async () => (await supabase.from('documents').select('*, suppliers(name), production_sections(name), document_lines(qty, item_id)').order('doc_date', { ascending: false }).limit(300)).data),
      ])
      setItems((it as unknown as Item[]) || [])
      const map: Record<string, number> = {}
      for (const s of (st as unknown as ItemStock[]) || []) map[s.item_id] = num(s.qty)
      setStock(map)
      setCats((ct as unknown as Category[]) || [])
      setSuppliers((sp as unknown as Supplier[]) || [])
      const mvRows = ((mv as unknown as Movement[]) || []).filter((m) => (m.created_at || '').slice(0, 10) >= from && (m.created_at || '').slice(0, 10) <= to)
      setMovs(mvRows)
      const dcRows = ((dc as unknown as Doc[]) || []).filter((d) => d.doc_date >= from && d.doc_date <= to)
      setDocs(dcRows)
      setLoading(false)
    }
    load()
  }, [from, to, refreshN])

  const filteredItems = useMemo(() => {
    const t = q.trim().toLowerCase()
    return items.filter((i) => {
      if (t && !(i.name.toLowerCase().includes(t) || i.code.toLowerCase().includes(t))) return false
      if (cat && i.category_id !== cat) return false
      const qty = num(stock[i.id])
      if (stockFilter === 'in' && qty <= 0) return false
      if (stockFilter === 'out' && qty > 0) return false
      return true
    })
  }, [items, q, cat, stockFilter, stock])

  const balancesRows = filteredItems.map((i) => ({
    'الكود': i.code, 'الصنف': i.name, 'التصنيف': i.categories?.name || '', 'الوحدة': i.units?.name || '',
    'الرصيد': num(stock[i.id]), 'حد الطلب': num(i.min_qty),
  }))

  const movementRows = movs.map((m) => ({
    'التاريخ': fmtDateTime(m.created_at), 'النوع': DOC_LABEL[m.movement_type], 'الكود': m.items?.code || '',
    'الصنف': m.items?.name || '', 'الكمية': num(m.qty), 'المستند': m.doc_no || '', 'المستخدم': m.user_name || '',
  }))

  const shortageRows = items
    .filter((i) => i.is_active && num(stock[i.id]) <= num(i.min_qty))
    .map((i) => ({
      'الكود': i.code, 'الصنف': i.name, 'التصنيف': i.categories?.name || '',
      'الرصيد': num(stock[i.id]), 'حد الطلب': num(i.min_qty), 'النقص': Math.max(0, num(i.min_qty) - num(stock[i.id])),
    }))

  const supplierRows = useMemo(() => {
    const m = new Map<string, { inQty: number; retQty: number; invoices: number }>()
    for (const d of docs) {
      if (!d.supplier_id) continue
      const cur = m.get(d.supplier_id) || { inQty: 0, retQty: 0, invoices: 0 }
      const qty = (d.document_lines || []).reduce((a, l) => a + num(l.qty), 0)
      if (d.doc_type === 'in' && d.status === 'approved') { cur.inQty += qty; cur.invoices += 1 }
      if (d.doc_type === 'ret_supplier' && d.status === 'approved') cur.retQty += qty
      m.set(d.supplier_id, cur)
    }
    return suppliers.map((s) => ({
      'المورد': s.name, 'التليفون': s.phone || '', 'عدد الفواتير': m.get(s.id)?.invoices || 0,
      'الكمية الموردة': m.get(s.id)?.inQty || 0, 'المرتجعات': m.get(s.id)?.retQty || 0,
    })).sort((a, b) => b['الكمية الموردة'] - a['الكمية الموردة'])
  }, [suppliers, docs])

  const wasteRows = useMemo(() => {
    return docs
      .filter((d) => ['waste', 'ret_supplier', 'ret_production'].includes(d.doc_type) && d.status === 'approved')
      .map((d) => ({
        'المستند': d.doc_no, 'النوع': DOC_LABEL[d.doc_type], 'التاريخ': fmtDate(d.doc_date),
        'الجهة/السبب': d.suppliers?.name || d.reason || d.production_sections?.name || '—',
        'الكمية': (d.document_lines || []).reduce((a, l) => a + num(l.qty), 0),
      }))
  }, [docs])

  const itemMovs = useMemo(() => movs.filter((m) => m.item_id === itemId), [movs, itemId])
  const currentItem = items.find((i) => i.id === itemId)

  const rows: Record<string, unknown>[] = tab === 'balances' ? balancesRows
    : tab === 'movement' ? movementRows
    : tab === 'shortage' ? shortageRows
    : tab === 'suppliers' ? supplierRows
    : tab === 'waste' ? wasteRows
    : itemMovs.map((m) => ({
        'التاريخ': fmtDateTime(m.created_at), 'النوع': DOC_LABEL[m.movement_type],
        'الكمية': num(m.qty), 'المستند': m.doc_no || '', 'المستخدم': m.user_name || '',
      }))

  const exportExcel = async () => {
    const XLSX = await getXLSX()
    if (!rows.length) { toast('لا توجد بيانات للتصدير', 'err'); return }
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), TABS.find((t) => t.key === tab)?.label || 'تقرير')
    XLSX.writeFile(wb, `${TABS.find((t) => t.key === tab)?.label}-${todayISO()}.xlsx`)
  }

  if (loading) return <Loading />

  const headers = rows.length ? Object.keys(rows[0]) : []

  return (
    <div className="flex flex-col h-[calc(100dvh-176px)] lg:h-[calc(100dvh-136px)]">
      <div className="shrink-0 space-y-3 pb-3 no-print">
      <PageHeader title="التقارير" subtitle="كل التقارير بالكميات فقط" actions={
        can('reports', 'export') ? (
          <>
            <button className="btn-primary" onClick={() => printArea()}><Printer size={18} /> طباعة / PDF</button>
            <button className="btn bg-brand-600 text-white hover:bg-brand-700" onClick={exportExcel}><Download size={18} /> Excel</button>
          </>
        ) : undefined
      } />

      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={cx('tab', tab === t.key && 'tab-active')}>
            {t.label}
          </button>
        ))}
      </div>

      <Card className="!mb-0 no-print">
        <div className="flex flex-wrap gap-2 items-center">
          {(tab === 'balances' || tab === 'shortage') && (
            <>
              <SearchBox value={q} onChange={setQ} />
              <Select className="min-w-[160px]" value={cat} onChange={setCat} label="التصنيف"
                options={[{ value: '', label: 'كل التصنيفات' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
              <Select className="min-w-[150px]" value={stockFilter} onChange={(v) => setStockFilter(v as typeof stockFilter)} label="الرصيد"
                options={[
                  { value: 'all', label: 'الكل' },
                  { value: 'in', label: 'فيه رصيد' },
                  { value: 'out', label: 'بدون رصيد' },
                ]} />
            </>
          )}
          {tab === 'itemcard' && (
            <Select className="w-full md:!w-[360px]" value={itemId} onChange={setItemId} placeholder="اختر الصنف" label="الصنف"
              options={items.map((i) => ({ value: i.id, label: `${i.code} — ${i.name}` }))} />
          )}
          {(tab === 'movement' || tab === 'suppliers' || tab === 'waste' || tab === 'itemcard') && (
            <>
              <input type="date" className="input !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
              <input type="date" className="input !w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
            </>
          )}
        </div>
      </Card>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
      {tab === 'itemcard' && currentItem && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          <div className="rounded-bento bg-brand text-white p-4">
            <p className="text-[11px] opacity-80">الرصيد الحالي</p>
            <p className="text-2xl font-bold">{fmtQty(num(stock[currentItem.id]))}</p>
          </div>
          <div className="card !p-4">
            <p className="text-[11px] text-brand-700/60">حد الطلب</p>
            <p className="text-2xl font-bold">{fmtQty(currentItem.min_qty)}</p>
          </div>
          <div className="card !p-4">
            <p className="text-[11px] text-brand-700/60">عدد الحركات بالفترة</p>
            <p className="text-2xl font-bold">{itemMovs.length}</p>
          </div>
        </div>
      )}

      <Card className="print-area">
        <div className="hidden print:block mb-4">
          <h2 className="font-bold text-lg">{settings?.company_name || 'جلاسبي فارما'} — {TABS.find((t) => t.key === tab)?.label}</h2>
          <p className="text-xs">من {fmtDate(from)} إلى {fmtDate(to)}</p>
        </div>
        {rows.length === 0 ? <EmptyState text="لا توجد بيانات" sub="غيّر الفترة أو الفلاتر" /> : (
          <div className="overflow-x-auto lg:overflow-visible">
            <table className="tbl min-w-[620px] lg:min-w-0">
              <thead className="sticky top-0 z-10 bg-cream-100 dark:bg-[#1b2a22]"><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.slice(0, 500).map((r, idx) => (
                  <tr key={idx}>
                    {headers.map((h) => {
                      const v = r[h]
                      const isNum = typeof v === 'number'
                      return <td key={h} className={cx('text-xs', isNum && 'font-bold')}>{isNum ? fmtQty(v as number) : String(v ?? '')}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 500 && <p className="text-xs text-center py-3 text-brand-700/50">يتم عرض أول 500 صف — استخدم Excel للكل</p>}
          </div>
        )}
      </Card>
      </div>
    </div>
  )
}
