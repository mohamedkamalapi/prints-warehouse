import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { SettingsProvider } from './context/SettingsContext'
import { ToastProvider } from './components/ui'
import { Layout } from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Inventory from './pages/Inventory'
import DocsPage from './pages/DocsPage'
import NewOutgoing from './pages/NewOutgoing'
import Suppliers from './pages/Suppliers'
import Reports from './pages/Reports'
import Users from './pages/Users'
import Settings from './pages/Settings'
import StockCount from './pages/StockCount'
import type { Screen } from './lib/types'
import { Loading } from './components/ui'

function Guard({ screen, children }: { screen: Screen; children: React.ReactNode }) {
  const { can } = useAuth()
  const loc = useLocation()
  if (!can(screen, 'view')) return <Navigate to="/" replace state={{ from: loc.pathname }} />
  return <>{children}</>
}

function Shell() {
  const { session, loading, profile } = useAuth()
  if (loading) return <div className="min-h-screen grid place-items-center bg-cream"><Loading text="جارٍ تحميل النظام..." /></div>
  if (!session) return <Navigate to="/login" replace />
  if (!profile) {
    return (
      <div className="min-h-screen grid place-items-center bg-cream p-6 text-center">
        <div>
          <p className="font-bold text-lg mb-2">الحساب غير مُهيأ</p>
          <p className="text-sm text-brand-700/60">تواصل مع مدير النظام لضبط صلاحيات هذا المستخدم.</p>
        </div>
      </div>
    )
  }
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Guard screen="dashboard"><Dashboard /></Guard>} />
        <Route path="/inventory" element={<Guard screen="inventory"><Inventory /></Guard>} />
        <Route path="/incoming" element={<Guard screen="incoming"><DocsPage docTypes={['in']} title="الوارد" subtitle="فواتير الوارد من الموردين" screen="incoming" /></Guard>} />
        <Route path="/incoming/new" element={<Guard screen="incoming"><NewOutgoing type="in" /></Guard>} />
        <Route path="/outgoing" element={<Guard screen="outgoing"><DocsPage docTypes={['out']} title="الصادر" subtitle="صرف للإنتاج والتصنيع" screen="outgoing" /></Guard>} />
        <Route path="/outgoing/new" element={<Guard screen="outgoing"><NewOutgoing /></Guard>} />
        <Route path="/returns" element={<Guard screen="returns"><DocsPage docTypes={['ret_supplier', 'ret_production', 'waste', 'adjust']} title="المرتجعات والهالك" subtitle="مرتجعات الموردين والإنتاج، الهالك، وتسوية الجرد" screen="returns" /></Guard>} />
        <Route path="/count" element={<Guard screen="returns"><StockCount /></Guard>} />
        <Route path="/suppliers" element={<Guard screen="suppliers"><Suppliers /></Guard>} />
        <Route path="/reports" element={<Guard screen="reports"><Reports /></Guard>} />
        <Route path="/users" element={<Guard screen="users"><Users /></Guard>} />
        <Route path="/settings" element={<Guard screen="settings"><Settings /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}

export default function App() {
  return (
    <SettingsProvider>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/*" element={<Shell />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </SettingsProvider>
  )
}
