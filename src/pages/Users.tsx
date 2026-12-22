import { useEffect, useState } from 'react'
import { Plus, Pencil, KeyRound, LogOut, Power, ScrollText, ShieldCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Card, EmptyState, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { ACTIONS, ROLE_LABEL, ROLES, SCREENS, rolePreset } from '../lib/permissions'
import { cx, fmtDateTime } from '../lib/utils'
import type { Action, AuditEntry, Permission, Profile, Role, Screen } from '../lib/types'

type Matrix = Record<Screen, Record<Action, boolean>>

export default function Users() {
  const { profile, can } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState<'users' | 'audit'>('users')
  const [users, setUsers] = useState<Profile[]>([])
  const [perms, setPerms] = useState<Permission[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Profile | null>(null)
  const [form, setForm] = useState({ full_name: '', username: '', password: '', phone: '', role: 'assistant' as Role, is_active: true })
  const [matrix, setMatrix] = useState<Matrix>(rolePreset('assistant'))
  const [resetUser, setResetUser] = useState<Profile | null>(null)
  const [newPass, setNewPass] = useState('')

  const load = async () => {
    setLoading(true)
    const [u, p, a] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase.from('user_permissions').select('*'),
      supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(150),
    ])
    setUsers((u.data as Profile[]) || [])
    setPerms((p.data as Permission[]) || [])
    setAudit((a.data as AuditEntry[]) || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const matrixOf = (userId: string): Matrix => {
    const u = users.find((x) => x.id === userId)
    const preset = u ? rolePreset(u.role) : null
    const m = {} as Matrix
    for (const s of SCREENS) {
      const row = perms.find((p) => p.user_id === userId && p.screen === s.key)
      m[s.key] = {
        view: row ? row.can_view : (preset?.[s.key].view ?? false),
        add: row ? row.can_add : (preset?.[s.key].add ?? false),
        edit: row ? row.can_edit : (preset?.[s.key].edit ?? false),
        cancel: row ? row.can_cancel : (preset?.[s.key].cancel ?? false),
        export: row ? row.can_export : (preset?.[s.key].export ?? false),
      }
    }
    return m
  }

  const openNew = () => {
    setEditing(null)
    setForm({ full_name: '', username: '', password: '', phone: '', role: 'assistant', is_active: true })
    setMatrix(rolePreset('assistant'))
    setOpen(true)
  }

  const openEdit = (u: Profile) => {
    setEditing(u)
    setForm({ full_name: u.full_name, username: u.username, password: '', phone: u.phone || '', role: u.role, is_active: u.is_active })
    setMatrix(matrixOf(u.id))
    setOpen(true)
  }

  const applyRole = (role: Role) => {
    setForm((f) => ({ ...f, role }))
    setMatrix(rolePreset(role))
  }

  const toggle = (screen: Screen, action: Action) => {
    setMatrix((m) => ({ ...m, [screen]: { ...m[screen], [action]: !m[screen][action] } }))
  }

  const savePerms = async (userId: string) => {
    const rows = SCREENS.map((s) => ({
      user_id: userId, screen: s.key,
      can_view: matrix[s.key].view, can_add: matrix[s.key].add, can_edit: matrix[s.key].edit,
      can_cancel: matrix[s.key].cancel, can_export: matrix[s.key].export,
    }))
    const { error } = await supabase.from('user_permissions').upsert(rows, { onConflict: 'user_id,screen' })
    if (error) throw error
  }

  const save = async () => {
    if (!form.full_name.trim() || !form.username.trim()) { toast('الاسم واسم الدخول مطلوبان', 'err'); return }
    try {
      if (editing) {
        const { error } = await supabase.from('profiles')
          .update({ full_name: form.full_name.trim(), phone: form.phone || null, role: form.role, is_active: form.is_active })
          .eq('id', editing.id)
        if (error) throw error
        await savePerms(editing.id)
        toast('تم تحديث المستخدم والصلاحيات')
      } else {
        if (form.password.length < 6) { toast('كلمة المرور ٦ أحرف على الأقل', 'err'); return }
        const { data, error } = await supabase.rpc('admin_create_user', {
          p_username: form.username.trim(), p_password: form.password,
          p_full_name: form.full_name.trim(), p_role: form.role, p_phone: form.phone || null,
        })
        if (error) throw error
        await savePerms(data as string)
        toast('تم إضافة المستخدم — سلّمه اسم الدخول وكلمة المرور')
      }
      setOpen(false)
      load()
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message || 'تعذر الحفظ'
      toast(msg.includes('duplicate') || msg.includes('مستخدم بالفعل') ? 'اسم الدخول مستخدم بالفعل' : msg, 'err')
    }
  }

  const resetPassword = async () => {
    if (!resetUser) return
    if (newPass.length < 6) { toast('كلمة المرور ٦ أحرف على الأقل', 'err'); return }
    const { error } = await supabase.rpc('admin_reset_password', { p_user: resetUser.id, p_password: newPass })
    if (error) { toast(error.message, 'err'); return }
    toast('تم تغيير كلمة المرور')
    setResetUser(null); setNewPass('')
  }

  const revoke = async (u: Profile) => {
    const { error } = await supabase.rpc('admin_revoke_sessions', { p_user: u.id })
    if (error) { toast(error.message, 'err'); return }
    toast('تم إنهاء جلسات المستخدم على كل الأجهزة')
    load()
  }

  const toggleActive = async (u: Profile) => {
    const { error } = await supabase.from('profiles').update({ is_active: !u.is_active }).eq('id', u.id)
    if (error) { toast(error.message, 'err'); return }
    toast(u.is_active ? 'تم إيقاف المستخدم' : 'تم تفعيل المستخدم')
    load()
  }

  if (loading) return <Loading />

  return (
    <div>
      <PageHeader title="المستخدمين والصلاحيات" subtitle={`${users.length} مستخدم`} actions={
        can('users', 'add') ? <button className="btn-primary" onClick={openNew}><Plus size={18} /> مستخدم جديد</button> : <span />
      } />

      <div className="flex gap-2 mb-4">
        <button onClick={() => setTab('users')} className={cx('btn !min-h-[44px]', tab === 'users' ? 'bg-brand text-white' : 'bg-white dark:bg-[#132019]')}>
          <ShieldCheck size={18} /> المستخدمون
        </button>
        <button onClick={() => setTab('audit')} className={cx('btn !min-h-[44px]', tab === 'audit' ? 'bg-brand text-white' : 'bg-white dark:bg-[#132019]')}>
          <ScrollText size={18} /> سجل النشاط
        </button>
      </div>

      {tab === 'users' ? (
        <>
          <Card className="hidden lg:block">
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>الاسم</th><th>اسم الدخول</th><th>الدور</th><th>التليفون</th><th>الحالة</th><th>أُنشئ</th><th></th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="font-semibold text-sm">{u.full_name}{u.id === profile?.id && <span className="text-[10px] text-brand-700/50"> (أنت)</span>}</td>
                      <td className="font-mono text-xs">{u.username}</td>
                      <td><span className="chip bg-cream-100 dark:bg-[#1b2a22]">{ROLE_LABEL[u.role]}</span></td>
                      <td className="text-xs">{u.phone || '—'}</td>
                      <td><span className={cx('chip', u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700')}>{u.is_active ? 'نشط' : 'موقوف'}</span></td>
                      <td className="text-xs text-brand-700/60">{fmtDateTime(u.created_at)}</td>
                      <td>
                        <div className="flex gap-1 justify-end">
                          {can('users', 'edit') && <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => openEdit(u)} aria-label="تعديل"><Pencil size={15} /></button>}
                          {can('users', 'edit') && u.id !== profile?.id && (
                            <>
                              <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => setResetUser(u)} aria-label="كلمة المرور"><KeyRound size={15} /></button>
                              <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => revoke(u)} aria-label="إنهاء الجلسات"><LogOut size={15} /></button>
                              <button className="btn-ghost !min-h-[36px] !px-2.5" onClick={() => toggleActive(u)} aria-label="إيقاف/تفعيل"><Power size={15} /></button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="lg:hidden space-y-2">
            {users.map((u) => (
              <div key={u.id} className="card !p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-bold text-sm">{u.full_name}</p>
                    <p className="text-[11px] text-brand-700/50">{u.username} · {ROLE_LABEL[u.role]}</p>
                  </div>
                  <span className={cx('chip', u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700')}>{u.is_active ? 'نشط' : 'موقوف'}</span>
                </div>
                <div className="flex gap-1 mt-3 justify-end">
                  {can('users', 'edit') && <button className="btn-ghost !min-h-[38px] !px-3 text-xs" onClick={() => openEdit(u)}><Pencil size={14} /> تعديل</button>}
                  {can('users', 'edit') && u.id !== profile?.id && (
                    <>
                      <button className="btn-ghost !min-h-[38px] !px-3 text-xs" onClick={() => setResetUser(u)}><KeyRound size={14} /></button>
                      <button className="btn-ghost !min-h-[38px] !px-3 text-xs" onClick={() => revoke(u)}><LogOut size={14} /></button>
                      <button className="btn-ghost !min-h-[38px] !px-3 text-xs" onClick={() => toggleActive(u)}><Power size={14} /></button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <Card>
          {audit.length === 0 ? <EmptyState text="لا يوجد نشاط مسجل" /> : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>التفاصيل</th></tr></thead>
                <tbody>
                  {audit.map((a) => (
                    <tr key={a.id}>
                      <td className="text-xs whitespace-nowrap">{fmtDateTime(a.created_at)}</td>
                      <td className="text-xs font-semibold">{a.user_name || '—'}</td>
                      <td className="text-xs">{a.action}</td>
                      <td className="text-[11px] text-brand-700/60 max-w-[320px] truncate">
                        {a.details ? JSON.stringify(a.details) : (a.entity || '')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `تعديل ${editing.full_name}` : 'مستخدم جديد'} wide>
        <div className="space-y-4">
          <div className="grid md:grid-cols-2 gap-3">
            <Field label="الاسم الكامل *"><input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
            <Field label="اسم الدخول *" hint={editing ? 'لا يمكن تغييره بعد الإنشاء' : 'حروف إنجليزية بدون مسافات'}>
              <input className="input" value={form.username} disabled={!!editing} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            </Field>
            <Field label="التليفون"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="الدور">
              <select className="input" value={form.role} onChange={(e) => applyRole(e.target.value as Role)}>
                {ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select>
            </Field>
            {!editing && (
              <Field label="كلمة مرور مؤقتة *"><input className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
            )}
          </div>

          <div>
            <p className="text-sm font-bold mb-2">الصلاحيات التفصيلية</p>
            <p className="text-[11px] text-brand-700/50 mb-3">اختيار الدور يملأ الصلاحيات تلقائيًا، ويمكنك تعديلها بعد ذلك.</p>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr><th>الشاشة</th>{ACTIONS.map((a) => <th key={a.key} className="text-center">{a.label}</th>)}</tr>
                </thead>
                <tbody>
                  {SCREENS.map((s) => (
                    <tr key={s.key}>
                      <td className="text-xs font-semibold whitespace-nowrap">{s.label}</td>
                      {ACTIONS.map((a) => (
                        <td key={a.key} className="text-center">
                          <input type="checkbox" className="w-5 h-5 accent-[#0F5132]"
                            checked={matrix[s.key][a.key]} onChange={() => toggle(s.key, a.key)} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="w-5 h-5 accent-[#0F5132]" />
            المستخدم نشط
          </label>

          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setOpen(false)}>إلغاء</button>
            <button className="btn-primary" onClick={save}>حفظ</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!resetUser} onClose={() => setResetUser(null)} title={`كلمة مرور ${resetUser?.full_name || ''}`}>
        <Field label="كلمة المرور الجديدة"><input className="input" value={newPass} onChange={(e) => setNewPass(e.target.value)} /></Field>
        <div className="flex justify-end gap-2 mt-4">
          <button className="btn-ghost" onClick={() => setResetUser(null)}>إلغاء</button>
          <button className="btn-primary" onClick={resetPassword}>تغيير</button>
        </div>
      </Modal>
    </div>
  )
}
