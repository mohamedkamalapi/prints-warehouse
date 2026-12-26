import { useEffect, useMemo, useState } from 'react'
import { cached } from '../lib/cache'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, LineChart, Line, XAxis, YAxis, CartesianGrid, Legend,
} from 'recharts'
import { AlertTriangle, Package, ArrowDownToLine, ArrowUpFromLine, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { Card, Loading, PageHeader, EmptyState } from '../components/ui'
import { useRefreshSignal } from '../lib/useRefresh'
import { cx, daysAgoISO, DOC_LABEL, fmtDateTime, fmtQty, monthKey, monthLabel, num, todayISO } from '../lib/utils'
import type { Category, Item, ItemStock, Movement, Supplier } from '../lib/types'

type Period = 'today' | 'week' | 'month' | 'custom'

interface DocRow { id: string; supplier_id: string | null; suppliers?: { name: string } | null; doc_type: string; status: string; reason?: string | null }

const COLORS = ['#0F5132', '#6FA98B', '#F5D77F', '#C9A227', '#A6CBB6', '#DCD2BB', '#3F8463', '#E9E2D1']

export default function Dashboard() {
  const { can, profile } = useAuth()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const refreshN = useRefreshSignal()
  const [period, setPeriod] = useState<Period>('month')
  const [from, setFrom] = useState(daysAgoISO(30))
  const [to, setTo] = useState(todayISO())
  const [items, setItems] = useState<Item[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [cats, setCats] = useState<Category[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [movs, setMovs] = useState<Movement[]>([])
  const [docs, setDocs] = useState<DocRow[]>([])
  const [yearMovs, setYearMovs] = useState<Movement[]>([])

  useEffect(() => {
    if (period === 'today') { setFrom(todayISO()); setTo(todayISO()) }
    if (period === 'week') { setFrom(daysAgoISO(7)); setTo(todayISO()) }
    if (period === 'month') { setFrom(daysAgoISO(30)); setTo(todayISO()) }
  }, [period])

  useEffect(() => {
    let alive = true
    const load = async () => {
      setLoading(true)
      const [it, st, ct, sp, mv, dc, ym] = await Promise.all([
        cached('items', 120000, async () => (await supabase.from('items').select('*, categories(name), units(name)').order('code')).data),
        cached('stock', 120000, async () => (await supabase.from('item_stock').select('*')).data),
        cached('cats', 300000, async () => (await supabase.from('categories').select('*').order('sort_order')).data),
        cached('suppliers', 300000, async () => (await supabase.from('suppliers').select('*').order('name')).data),
        cached('movs', 120000, async () => (await supabase.from('stock_movements').select('id,document_id,item_id,qty,movement_type,doc_no,user_name,created_at,items(code,name)').order('created_at', { ascending: false }).limit(300)).data),
        cached('docs_full', 120000, async () => (await supabase.from('documents').select('id,supplier_id,doc_type,status,reason,doc_date,suppliers(name)').order('doc_date', { ascending: false }).limit(300)).data),
        cached('movs_year', 300000, async () => (await supabase.from('stock_movements').select('id,item_id,qty,movement_type,created_at').order('created_at', { ascending: false }).limit(2000)).data),
      ])
      if (!alive) return
      setItems((it as unknown as Item[]) || [])
      const map: Record<string, number> = {}
      for (const s of (st as unknown as ItemStock[]) || []) map[s.item_id] = num(s.qty)
      setStock(map)
      setCats((ct as unknown as Category[]) || [])
      setSuppliers((sp as unknown as Supplier[]) || [])
      const mvRows = ((mv as unknown as Movement[]) || []).filter((m) => (m.created_at || '').slice(0, 10) >= from && (m.created_at || '').slice(0, 10) <= to)
      setMovs(mvRows)
      setDocs((((dc as unknown as { doc_date: string }[]) || []).filter((d) => d.doc_date >= from && d.doc_date <= to)) as unknown as DocRow[])
      setYearMovs(((ym as unknown as Movement[]) || []).filter((m) => (m.created_at || '') >= daysAgoISO(365)))
      setLoading(false)
    }
    load()
    return () => { alive = false }
  }, [from, to, refreshN])

  const kpis = useMemo(() => {
    const inQty = movs.filter((m) => m.movement_type === 'in' || m.movement_type === 'ret_production').reduce((a, m) => a + num(m.qty), 0)
    const outQty = Math.abs(movs.filter((m) => m.movement_type === 'out').reduce((a, m) => a + num(m.qty), 0))
    const retWaste = Math.abs(movs.filter((m) => m.movement_type === 'waste' || m.movement_type === 'ret_supplier').reduce((a, m) => a + num(m.qty), 0))
    const below = items.filter((i) => i.is_active && num(i.min_qty) > 0 && num(stock[i.id]) <= num(i.min_qty)).length
    return { inQty, outQty, retWaste, below, itemsCount: items.filter((i) => i.is_active).length }
  }, [movs, items, stock])

  const topItems = useMemo(() => {
    return items
      .map((i) => ({ name: i.name, code: i.code, qty: num(stock[i.id]) }))
      .filter((x) => x.qty > 0)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 7)
  }, [items, stock])

  const catDist = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of items) {
      const name = i.categories?.name || 'بدون تصنيف'
      m.set(name, (m.get(name) || 0) + Math.max(0, num(stock[i.id])))
    }
    return [...m.entries()].map(([name, value]) => ({ name, value })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value)
  }, [items, stock])

  const topSuppliers = useMemo(() => {
    const docSupplier = new Map<string, string>()
    for (const d of docs) if (d.supplier_id) docSupplier.set(d.id, d.suppliers?.name || 'بدون اسم')
    const m = new Map<string, number>()
    for (const mv of movs) {
      if (mv.movement_type !== 'in' || !mv.document_id) continue
      const name = docSupplier.get(mv.document_id)
      if (!name) continue
      m.set(name, (m.get(name) || 0) + num(mv.qty))
    }
    return [...m.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 5)
  }, [movs, docs])

  const monthly = useMemo(() => {
    const m = new Map<string, { in: number; out: number }>()
    for (const mv of yearMovs) {
      const k = monthKey(mv.created_at)
      const cur = m.get(k) || { in: 0, out: 0 }
      if (mv.movement_type === 'in' || mv.movement_type === 'ret_production') cur.in += num(mv.qty)
      if (mv.movement_type === 'out') cur.out += Math.abs(num(mv.qty))
      m.set(k, cur)
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-6)
      .map(([k, v]) => ({ month: monthLabel(k), وارد: Math.round(v.in), صادر: Math.round(v.out) }))
  }, [yearMovs])

  const topIssued = useMemo(() => {
    const m = new Map<string, number>()
    for (const mv of movs) {
      if (mv.movement_type !== 'out') continue
      const name = mv.items?.name || '—'
      m.set(name, (m.get(name) || 0) + Math.abs(num(mv.qty)))
    }
    return [...m.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 6)
  }, [movs])

  const wasteByReason = useMemo(() => {
    const m = new Map<string, number>()
    for (const mv of movs) {
      if (mv.movement_type !== 'waste') continue
      const doc = docs.find((d) => d.id === mv.document_id)
      const key = doc?.reason || 'غير محدد'
      m.set(key, (m.get(key) || 0) + Math.abs(num(mv.qty)))
    }
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  }, [movs, docs])

  const recent = movs.slice(0, 10)

  /* أي حركة في القايمة بتفتح مستندها على طول */
  const openDoc = (m: { document_id?: string | null; movement_type?: string }) => {
    if (!m.document_id) return
    const t = m.movement_type || ''
    const path = t === 'in' ? '/incoming' : t === 'out' ? '/outgoing' : '/returns'
    navigate(`${path}?doc=${m.document_id}`)
  }
  const maxTop = Math.max(1, ...topItems.map((t) => t.qty))
  const totalCat = catDist.reduce((a, c) => a + c.value, 0)

  if (loading) return <Loading />

  const canAdd = can('incoming', 'add') || can('outgoing', 'add')

  return (
    <div className="flex flex-col h-[calc(100dvh-176px)] lg:h-[calc(100dvh-136px)]">
      {/* ===== المثبّت فوق: العنوان + الفترة + كروت الأصناف ===== */}
      <div className="shrink-0">
      <PageHeader
        title={`أهلاً أستاذ ${profile?.full_name || ''}`}
        actions={
          <>
            <div className="flex gap-1.5 bg-white dark:bg-[#132019] rounded-2xl p-1.5 border border-cream-300 dark:border-[#24382c] shadow-sm max-w-full overflow-x-auto">
              {([['today', 'اليوم'], ['week', 'أسبوع'], ['month', 'شهر'], ['custom', 'مخصص']] as [Period, string][]).map(([k, l]) => (
                <button key={k} onClick={() => setPeriod(k)}
                  className={cx(
                    'px-4 min-h-[40px] rounded-xl text-xs font-bold transition',
                    period === k ? 'bg-brand text-white shadow-sm' : 'text-brand-800/70 hover:bg-cream-100 dark:text-cream-200/70 dark:hover:bg-[#1b2a22]'
                  )}>
                  {l}
                </button>
              ))}
            </div>
          </>
        }
      />

      {period === 'custom' && (
        <Card className="mb-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div><label className="label">من</label>
              <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div><label className="label">إلى</label>
              <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          </div>
        </Card>
      )}

      {/* ===== KPI cards ===== */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-4">
        <button onClick={() => navigate('/inventory')} className="rounded-bento bg-brand text-white p-5 shadow-bento text-right transition hover:brightness-110">
          <div className="flex items-center justify-between opacity-90"><span className="text-xs font-bold">الأصناف</span><Package size={18} /></div>
          <p className="text-3xl font-bold mt-2">{kpis.itemsCount}</p>
        </button>
        <button onClick={() => navigate('/incoming')} className="card !p-5 text-right transition hover:bg-cream-50 dark:hover:bg-[#1b2a22]">
          <div className="flex items-center justify-between text-brand-700/60 dark:text-cream-300/60"><span className="text-xs font-bold">وارد الفترة</span><ArrowDownToLine size={18} /></div>
          <p className="text-3xl font-bold mt-2 text-brand-800 dark:text-cream-100">{fmtQty(kpis.inQty)}</p>
        </button>
        <button onClick={() => navigate('/outgoing')} className="card !p-5 text-right transition hover:bg-cream-50 dark:hover:bg-[#1b2a22]">
          <div className="flex items-center justify-between text-brand-700/60 dark:text-cream-300/60"><span className="text-xs font-bold">صادر الإنتاج</span><ArrowUpFromLine size={18} /></div>
          <p className="text-3xl font-bold mt-2 text-brand-800 dark:text-cream-100">{fmtQty(kpis.outQty)}</p>
        </button>
        <button onClick={() => navigate('/inventory?filter=below')} className="rounded-bento bg-gold-soft p-5 shadow-bento text-right transition hover:brightness-105">
          <div className="flex items-center justify-between text-brand-900/70"><span className="text-xs font-bold">تحت حد الطلب</span><AlertTriangle size={18} /></div>
          <p className="text-3xl font-bold mt-2 text-brand-900">{kpis.below}</p>
        </button>
      </div>

      </div>

      {/* ===== اللي بيتحرك: كل اللي تحت الكروت ===== */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-1 px-1">
      {/* ===== 3 cards ===== */}
      <div className="grid md:grid-cols-3 gap-3 md:gap-4 mb-4">
        <Card>
          <h3 className="font-bold text-sm mb-4 text-brand-800 dark:text-cream-100">أكثر الأصناف كمية</h3>
          {topItems.length === 0 ? <EmptyState text="لا توجد أرصدة بعد" /> : (
            <div className="space-y-3">
              {topItems.map((t, idx) => (
                <div key={t.code}>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="font-semibold truncate max-w-[65%]">{t.name}</span>
                    <span className="font-bold text-brand-700 dark:text-cream-200">{fmtQty(t.qty)}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-cream-200 dark:bg-[#1e2f26] overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(6, (t.qty / maxTop) * 100)}%`, background: COLORS[idx % 2 === 0 ? 0 : 1] }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h3 className="font-bold text-sm mb-2 text-brand-800 dark:text-cream-100">توزيع التصنيفات</h3>
          {catDist.length === 0 ? <EmptyState text="لا توجد بيانات" /> : (
            <>
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={catDist} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={2} stroke="none">
                      {catDist.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => fmtQty(v as number)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1 mt-1">
                {catDist.slice(0, 4).map((c, i) => (
                  <div key={c.name} className="flex items-center gap-2 text-[11px]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="font-bold">{Math.round((c.value / Math.max(1, totalCat)) * 100)}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        <Card>
          <h3 className="font-bold text-sm mb-4 text-brand-800 dark:text-cream-100">أكثر الموردين (كمية)</h3>
          {topSuppliers.length === 0 ? <EmptyState text="لا توجد توريدات في الفترة" /> : (
            <div className="space-y-3">
              {topSuppliers.map((s) => (
                <div key={s.name} className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{s.name}</span>
                  <span className="text-xs font-bold text-brand-700 dark:text-gold-soft">{fmtQty(s.qty)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* ===== line + waste ===== */}
      <div className="grid md:grid-cols-3 gap-3 md:gap-4 mb-4">
        <Card className="lg:col-span-2">
          <h3 className="font-bold text-sm mb-3 text-brand-800 dark:text-cream-100">الوارد مقابل الصادر شهريًا</h3>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e6dfcd" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} width={46} tickCount={5}
                  tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                <Tooltip formatter={(v) => fmtQty(v as number)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="وارد" stroke="#0F5132" strokeWidth={3} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="صادر" stroke="#C9A227" strokeWidth={3} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <h3 className="font-bold text-sm mb-3 text-brand-800 dark:text-cream-100">الهالك حسب السبب</h3>
          {wasteByReason.length === 0 ? <EmptyState text="لا يوجد هالك في الفترة" /> : (
            <div className="space-y-3">
              {wasteByReason.map((w) => (
                <div key={w.name} className="flex items-center justify-between text-xs">
                  <span className="font-semibold">{w.name}</span>
                  <span className="font-bold text-red-600">{fmtQty(w.value)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 pt-3 border-t border-cream-200 dark:border-[#1e2f26] flex justify-between text-xs">
            <span className="text-brand-700/60">مرتجعات وهالك الفترة</span>
            <span className="font-bold">{fmtQty(kpis.retWaste)}</span>
          </div>
        </Card>
      </div>

      {/* ===== top issued + recent ===== */}
      <div className="grid md:grid-cols-3 gap-3 md:gap-4">
        <Card>
          <h3 className="font-bold text-sm mb-4 text-brand-800 dark:text-cream-100">أكثر الأصناف صرفًا للإنتاج</h3>
          {topIssued.length === 0 ? <EmptyState text="لا يوجد صرف في الفترة" /> : (
            <div className="space-y-3">
              {topIssued.map((t) => (
                <div key={t.name} className="flex items-center justify-between text-xs gap-2">
                  <span className="truncate font-semibold">{t.name}</span>
                  <span className="font-bold text-brand-700 dark:text-gold-soft">{fmtQty(t.qty)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="font-bold text-sm mb-3 text-brand-800 dark:text-cream-100">آخر الحركات</h3>
          {recent.length === 0 ? <EmptyState text="لا توجد حركات" /> : (
            <div className="overflow-x-auto lg:overflow-visible">
              <table className="tbl">
                <thead><tr><th>النوع</th><th>الصنف</th><th>الكمية</th><th className="hidden md:table-cell">المستند</th><th>الوقت</th><th className="w-8"></th></tr></thead>
                <tbody>
                  {recent.map((m) => (
                    <tr key={m.id} className="cursor-pointer hover:bg-cream-100/70 dark:hover:bg-[#1b2a22]"
                        onClick={() => openDoc(m)} title="افتح المستند">
                      <td className="whitespace-nowrap"><span className="chip bg-cream-100 dark:bg-[#1b2a22]">{DOC_LABEL[m.movement_type]}</span></td>
                      <td className="max-w-[180px] truncate">{m.items?.name || '—'}</td>
                      <td className={cx('font-bold whitespace-nowrap', num(m.qty) >= 0 ? 'text-emerald-700' : 'text-red-600')}>
                        {num(m.qty) > 0 ? '+' : ''}{fmtQty(m.qty)}
                      </td>
                      <td className="text-xs text-brand-700/60 whitespace-nowrap hidden md:table-cell">{m.doc_no || '—'}</td>
                      <td className="text-xs text-brand-700/70 whitespace-nowrap num">{fmtDateTime(m.created_at)}</td>
                      <td className="text-brand-700/40"><ChevronLeft size={15} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      </div>
    </div>
  )
}
