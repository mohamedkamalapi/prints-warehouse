import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Loader2, Lock, User } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Logo } from '../components/Logo'
import { useSettings } from '../context/SettingsContext'

export default function Login() {
  const { signIn } = useAuth()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) { setErr('أدخل اسم المستخدم وكلمة المرور'); return }
    setBusy(true); setErr('')
    try {
      await signIn(username, password)
      navigate('/', { replace: true })
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'تعذر تسجيل الدخول')
    } finally {
      setBusy(false)
    }
  }

  const company = settings?.company_name || 'جلاسبي فارما'
  const logo = settings?.logo_url

  return (
    <div className="min-h-screen bg-cream dark:bg-[#0d1512] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          {logo
            ? <img src={logo} alt="logo" className="w-24 h-24 mx-auto object-contain rounded-3xl bg-white p-2 shadow-bento" />
            : <Logo size={96} className="mx-auto rounded-3xl shadow-bento" />}
          <h1 className="mt-4 text-2xl font-bold text-brand-800 dark:text-cream-100">{company}</h1>
          <p className="text-sm text-brand-700/60 dark:text-cream-300/60 mt-1">نظام مخزن المطبوعات</p>
        </div>

        <form onSubmit={submit} className="card space-y-4">
          <div>
            <label className="label">اسم المستخدم</label>
            <div className="relative">
              <User size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-brand-700/40" />
              <input className="input pr-11" value={username} onChange={(e) => setUsername(e.target.value)}
                autoComplete="username" placeholder="اسم المستخدم" />
            </div>
          </div>
          <div>
            <label className="label">كلمة المرور</label>
            <div className="relative">
              <Lock size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-brand-700/40" />
              <input className="input pr-11 pl-12" type={show ? 'text' : 'password'} value={password}
                onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="••••••" />
              <button type="button" onClick={() => setShow(!show)}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-2 text-brand-700/40" aria-label="إظهار كلمة المرور">
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {err && <p className="text-sm font-semibold text-red-600 bg-red-50 rounded-2xl px-4 py-3">{err}</p>}

          <button type="submit" className="btn-primary w-full !min-h-[52px]" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" size={20} /> : null}
            {busy ? 'جارٍ الدخول...' : 'دخول'}
          </button>
          <p className="text-[11px] text-center text-brand-700/40 dark:text-cream-300/40">
            الدخول محفوظ على هذا الجهاز. للاستفسار تواصل مع مدير النظام.
          </p>
        </form>
      </div>
    </div>
  )
}
