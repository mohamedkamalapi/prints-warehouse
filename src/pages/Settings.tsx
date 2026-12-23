import { useEffect, useRef, useState } from 'react'
import { getXLSX } from '../lib/xlsx'
import { useNavigate } from 'react-router-dom'
import { Building2, Image as ImageIcon, Palette, ListTree, Hash, UserCircle, Database, Plus, LogOut, Save } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useRefreshSignal } from '../lib/useRefresh'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { Card, Field, Loading, PageHeader, useToast } from '../components/ui'
import { cx } from '../lib/utils'
import type { Category, Reason, Section, Settings as SettingsRow, Unit } from '../lib/types'

type Tab = 'company' | 'appearance' | 'lists' | 'numbering' | 'profile' | 'backup'
type ListTab = 'categories' | 'units' | 'sections' | 'waste' | 'returns'

export default function Settings() {
  const refreshN = useRefreshSignal()
  const { can, profile, signOut, reload } = useAuth()
  const { settings, reload: reloadSettings } = useSettings()
  const toast = useToast()
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<Tab>('company')
  const [form, setForm] = useState<SettingsRow | null>(null)
  const [saving, setSaving] = useState(false)
  const [lists, setLists] = useState<{ categories: Category[]; units: Unit[]; sections: Section[]; waste: Reason[]; returns: Reason[] }>({
    categories: [], units: [], sections: [], waste: [], returns: [],
  })
  const [newItem, setNewItem] = useState('')
  const [listTab, setListTab] = useState<ListTab>('categories')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [loading, setLoading] = useState(true)

  const editable = can('settings', 'edit')

  useEffect(() => {
    if (settings) setForm(settings)
    else setForm({
      id: 1, company_name: 'جلاسبي فارما', logo_url: null, address: null, phone: null,
      default_min_qty: 10, doc_prefix_in: 'IN', doc_prefix_out: 'OUT', doc_prefix_ret: 'RET',
      doc_prefix_waste: 'WST', doc_prefix_adj: 'ADJ', doc_start: 1001, theme: 'light',
      language: 'ar', date_format: 'dd/MM/yyyy', primary_color: '#0F5132',
    } as SettingsRow)
  }, [settings])

  const loadLists = async () => {
    try {
    const [c, u, s, w, r] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order'),
      supabase.from('units').select('*').order('name'),
      supabase.from('production_sections').select('*').order('name'),
      supabase.from('waste_reasons').select('*').order('name'),
      supabase.from('return_reasons').select('*').order('name'),
    ])
    setLists({
      categories: (c.data as Category[]) || [], units: (u.data as Unit[]) || [], sections: (s.data as Section[]) || [],
      waste: (w.data as Reason[]) || [], returns: (r.data as Reason[]) || [],
    })
    } catch (e) { console.error('lists load failed', e) }
    setLoading(false)
  }

  useEffect(() => { loadLists() }, [refreshN])

  const saveSettings = async () => {
    if (!form) return
    setSaving(true)
    const { error } = await supabase.from('settings').update({
      company_name: form.company_name, address: form.address, phone: form.phone,
      default_min_qty: Number(form.default_min_qty) || 0,
      doc_prefix_in: form.doc_prefix_in, doc_prefix_out: form.doc_prefix_out,
      doc_prefix_ret: form.doc_prefix_ret, doc_prefix_waste: form.doc_prefix_waste,
      doc_prefix_adj: form.doc_prefix_adj, doc_start: Number(form.doc_start) || 1001,
      date_format: form.date_format, primary_color: form.primary_color, updated_at: new Date().toISOString(),
    }).eq('id', 1)
    setSaving(false)
    if (error) { toast(error.message, 'err'); return }
    toast('تم حفظ الإعدادات')
    reloadSettings()
  }

  const uploadLogo = async (file: File) => {
    if (!file) return
    const path = `logo-${Date.now()}.${file.name.split('.').pop() || 'png'}`
    const { error } = await supabase.storage.from('branding').upload(path, file, { upsert: true })
    if (error) { toast('تعذر رفع اللوجو: ' + error.message, 'err'); return }
    const { data } = supabase.storage.from('branding').getPublicUrl(path)
    const { error: e2 } = await supabase.from('settings').update({ logo_url: data.publicUrl }).eq('id', 1)
    if (e2) { toast(e2.message, 'err'); return }
    toast('تم تحديث اللوجو')
    reloadSettings()
  }

  const tableFor = (t: ListTab): string => ({
    categories: 'categories', units: 'units', sections: 'production_sections',
    waste: 'waste_reasons', returns: 'return_reasons',
  }[t])

  const addListItem = async () => {
    if (!newItem.trim()) return
    const payload: Record<string, unknown> = { name: newItem.trim() }
    if (listTab === 'categories') payload.sort_order = lists.categories.length + 1
    const { error } = await supabase.from(tableFor(listTab)).insert(payload)
    if (error) { toast(error.message.includes('duplicate') ? 'الاسم موجود بالفعل' : error.message, 'err'); return }
    setNewItem('')
    toast('تمت الإضافة')
    loadLists()
  }

  const toggleListItem = async (t: ListTab, id: string, active: boolean) => {
    const { error } = await supabase.from(tableFor(t)).update({ is_active: !active }).eq('id', id)
    if (error) { toast(error.message, 'err'); return }
    loadLists()
  }

  const changePassword = async () => {
    if (newPass.length < 6) { toast('كلمة المرور ٦ أحرف على الأقل', 'err'); return }
    if (newPass !== confirmPass) { toast('كلمتا المرور غير متطابقتين', 'err'); return }
    const { error } = await supabase.auth.updateUser({ password: newPass })
    if (error) { toast(error.message, 'err'); return }
    toast('تم تغيير كلمة المرور')
    setNewPass(''); setConfirmPass('')
  }

  const backup = async () => {
    const XLSX = await getXLSX()
    const tables = ['items', 'suppliers', 'documents', 'document_lines', 'stock_movements', 'categories', 'units', 'settings', 'profiles', 'user_permissions', 'audit_log']
    const dump: Record<string, unknown> = { exported_at: new Date().toISOString() }
    for (const t of tables) {
      const { data } = await supabase.from(t).select('*').limit(20000)
      dump[t] = data || []
    }
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `نسخة-احتياطية-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((dump.items as Record<string, unknown>[]) || []), 'الأصناف')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((dump.stock_movements as Record<string, unknown>[]) || []), 'الحركات')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((dump.documents as Record<string, unknown>[]) || []), 'المستندات')
    XLSX.writeFile(wb, `نسخة-احتياطية-${new Date().toISOString().slice(0, 10)}.xlsx`)
    toast('تم تنزيل النسخة الاحتياطية (JSON + Excel)')
  }

  const logout = async () => { await signOut(); navigate('/login') }

  if (!form) return <Loading />

  const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: 'company', label: 'بيانات الشركة', icon: <Building2 size={18} /> },
    { key: 'appearance', label: 'المظهر', icon: <Palette size={18} /> },
    { key: 'lists', label: 'التصنيفات والوحدات', icon: <ListTree size={18} /> },
    { key: 'numbering', label: 'ترقيم المستندات', icon: <Hash size={18} /> },
    { key: 'profile', label: 'حسابي', icon: <UserCircle size={18} /> },
    { key: 'backup', label: 'نسخة احتياطية', icon: <Database size={18} /> },
  ]

  const currentList = listTab === 'categories' ? lists.categories : listTab === 'units' ? lists.units
    : listTab === 'sections' ? lists.sections : listTab === 'waste' ? lists.waste : lists.returns

  return (
    <div>
      <PageHeader title="الإعدادات" subtitle="إعدادات النظام والشركة" />

      <div className="flex gap-2 overflow-x-auto pb-2 mb-4 no-print">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={cx('tab', tab === t.key && 'tab-active')}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {tab === 'company' && (
        <Card>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="اسم المخزن / الشركة">
              <input className="input" value={form.company_name} disabled={!editable}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })} />
            </Field>
            <Field label="التليفون">
              <input className="input" value={form.phone || ''} disabled={!editable}
                onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <div className="lg:col-span-2">
              <Field label="العنوان">
                <input className="input" value={form.address || ''} disabled={!editable}
                  onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </Field>
            </div>
          </div>

          <div className="mt-5">
            <p className="label">اللوجو (يظهر في السايدبار وشاشة الدخول والتقارير)</p>
            <div className="flex items-center gap-4 flex-wrap">
              {form.logo_url
                ? <img src={form.logo_url} alt="logo" className="w-20 h-20 rounded-2xl object-contain bg-white border border-cream-300" />
                : <div className="w-20 h-20 rounded-2xl bg-cream-200 dark:bg-[#1b2a22] grid place-items-center"><ImageIcon size={24} /></div>}
              {editable && (
                <>
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} />
                  <button className="btn-ghost" onClick={() => fileRef.current?.click()}>رفع لوجو</button>
                  {form.logo_url && (
                    <button className="btn-danger" onClick={async () => {
                      await supabase.from('settings').update({ logo_url: null }).eq('id', 1)
                      reloadSettings(); toast('تم حذف اللوجو')
                    }}>حذف</button>
                  )}
                </>
              )}
            </div>
          </div>

          {editable && (
            <div className="flex justify-end mt-5">
              <button className="btn-primary" onClick={saveSettings} disabled={saving}><Save size={18} /> {saving ? 'جارٍ الحفظ...' : 'حفظ'}</button>
            </div>
          )}
        </Card>
      )}

      {tab === 'appearance' && (
        <Card>
          <div className="space-y-4">
            <div>
              <p className="label">الوضع الداكن</p>
              <div className="flex gap-2">
                {([['light', 'فاتح'], ['dark', 'داكن']] as const).map(([k, l]) => (
                  <button key={k} onClick={() => {
                    document.documentElement.classList.toggle('dark', k === 'dark')
                    localStorage.setItem('prints_theme', k)
                    toast(`تم التحويل إلى الوضع ${l}`)
                  }} className="btn-ghost">{l}</button>
                ))}
              </div>
            </div>
            <Field label="تنسيق التاريخ">
              <select className="input" value={form.date_format} disabled={!editable}
                onChange={(e) => setForm({ ...form, date_format: e.target.value })}>
                <option value="dd/MM/yyyy">31/12/2026</option>
                <option value="yyyy-MM-dd">2026-12-31</option>
              </select>
            </Field>
            <Field label="اللغة">
              <select className="input" value={form.language} disabled={!editable}
                onChange={(e) => setForm({ ...form, language: e.target.value })}>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </Field>
            {editable && <div className="flex justify-end"><button className="btn-primary" onClick={saveSettings}><Save size={18} /> حفظ</button></div>}
          </div>
        </Card>
      )}

      {tab === 'lists' && (
        <Card>
          <div className="flex gap-2 overflow-x-auto pb-2 mb-3">
            {([['categories', 'التصنيفات'], ['units', 'الوحدات'], ['sections', 'أقسام الإنتاج'], ['waste', 'أسباب الهالك'], ['returns', 'أسباب المرتجع']] as [ListTab, string][]).map(([k, l]) => (
              <button key={k} onClick={() => setListTab(k)}
                className={cx('btn !min-h-[40px] text-xs whitespace-nowrap', listTab === k ? 'bg-brand text-white' : 'bg-cream-100 dark:bg-[#1b2a22]')}>
                {l}
              </button>
            ))}
          </div>

          {editable && (
            <div className="flex gap-2 mb-4">
              <input className="input" placeholder="اسم جديد" value={newItem} onChange={(e) => setNewItem(e.target.value)} />
              <button className="btn-primary whitespace-nowrap" onClick={addListItem}><Plus size={18} /> إضافة</button>
            </div>
          )}

          <div className="space-y-2">
            {currentList.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-2xl bg-cream-100 dark:bg-[#1b2a22] px-4 py-3">
                <span className={cx('text-sm font-semibold', !c.is_active && 'line-through opacity-50')}>{c.name}</span>
                {editable && (
                  <button className="text-xs font-bold text-brand-700/60" onClick={() => toggleListItem(listTab, c.id, c.is_active)}>
                    {c.is_active ? 'إيقاف' : 'تفعيل'}
                  </button>
                )}
              </div>
            ))}
            {currentList.length === 0 && <p className="text-center text-xs text-brand-700/50 py-6">لا توجد عناصر</p>}
          </div>
        </Card>
      )}

      {tab === 'numbering' && (
        <Card>
          <div className="grid md:grid-cols-2 gap-4">
            {([['doc_prefix_in', 'بادئة الوارد'], ['doc_prefix_out', 'بادئة الصادر'], ['doc_prefix_ret', 'بادئة المرتجعات'], ['doc_prefix_waste', 'بادئة الهالك'], ['doc_prefix_adj', 'بادئة الجرد']] as [keyof SettingsRow, string][]).map(([k, l]) => (
              <Field key={String(k)} label={l}>
                <input className="input" value={String(form[k] ?? '')} disabled={!editable}
                  onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              </Field>
            ))}
            <Field label="بداية الترقيم" hint="يُستخدم عند أول مستند من كل نوع">
              <input type="number" className="input" value={form.doc_start} disabled={!editable}
                onChange={(e) => setForm({ ...form, doc_start: Number(e.target.value) })} />
            </Field>
            <Field label="حد الطلب الافتراضي للأصناف الجديدة">
              <input type="number" className="input" value={form.default_min_qty} disabled={!editable}
                onChange={(e) => setForm({ ...form, default_min_qty: Number(e.target.value) })} />
            </Field>
          </div>
          {editable && <div className="flex justify-end mt-4"><button className="btn-primary" onClick={saveSettings}><Save size={18} /> حفظ</button></div>}
        </Card>
      )}

      {tab === 'profile' && (
        <Card>
          <div className="flex items-center gap-3 mb-5">
            <div className="w-14 h-14 rounded-full bg-brand text-white grid place-items-center text-xl font-bold">
              {(profile?.full_name || '؟').slice(0, 1)}
            </div>
            <div>
              <p className="font-bold">{profile?.full_name}</p>
              <p className="text-xs text-brand-700/60">{profile?.username} · {profile?.role}</p>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-3 max-w-xl">
            <Field label="كلمة المرور الجديدة"><input type="password" className="input" value={newPass} onChange={(e) => setNewPass(e.target.value)} /></Field>
            <Field label="تأكيد كلمة المرور"><input type="password" className="input" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} /></Field>
          </div>
          <div className="flex flex-wrap gap-2 mt-4">
            <button className="btn-primary" onClick={changePassword}>تغيير كلمة المرور</button>
            <button className="btn-ghost" onClick={async () => { await reload(); toast('تم تحديث البيانات') }}>تحديث بياناتي</button>
            <button className="btn-danger" onClick={logout}><LogOut size={18} /> تسجيل الخروج</button>
          </div>
        </Card>
      )}

      {tab === 'backup' && (
        <Card>
          <h3 className="font-bold mb-2">نسخة احتياطية وتصدير</h3>
          <p className="text-sm text-brand-700/60 mb-4 leading-7">
            تنزيل نسخة كاملة من بيانات النظام (أصناف، موردين، مستندات، حركات، مستخدمين) بصيغة JSON وملف Excel للحركات.
          </p>
          <button className="btn-primary" onClick={backup}><Database size={18} /> تنزيل النسخة الاحتياطية</button>
          <div className="mt-6 rounded-2xl bg-cream-100 dark:bg-[#1b2a22] p-4 text-xs leading-6 text-brand-700/70">
            <p className="font-bold mb-1">ملاحظة للمدير</p>
            <p>يُنصح بتنزيل نسخة احتياطية أسبوعيًا وحفظها خارج الجهاز. البيانات محفوظة في قاعدة بيانات Supabase مع صلاحيات RLS.</p>
          </div>
        </Card>
      )}
    </div>
  )
}
