import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import { useAuth } from './lib/auth'
import { ConfigProvider } from './lib/config'
import ClosingPage from './pages/ClosingPage'
import HouseholdFormPage from './pages/HouseholdFormPage'
import HouseholdPage from './pages/HouseholdPage'
import LightTypesPage from './pages/LightTypesPage'
import LoginPage from './pages/LoginPage'
import MailingPage from './pages/MailingPage'
import MemberPage from './pages/MemberPage'
import OrderPage from './pages/OrderPage'
import PrintPage from './pages/PrintPage'
import RegistryPage from './pages/RegistryPage'
import SearchPage from './pages/SearchPage'
import SettingsPage from './pages/SettingsPage'

const CardsPrint = lazy(() => import('./pages/print/CardsPrint'))
const NameListPrint = lazy(() => import('./pages/print/NameListPrint'))
const ApplicationFormPrint = lazy(() => import('./pages/print/ApplicationFormPrint'))
const LabelsPrint = lazy(() => import('./pages/print/LabelsPrint'))
const WenshuPrint = lazy(() => import('./pages/print/WenshuPrint'))
const ImportPage = lazy(() => import('./pages/ImportPage'))
const AuditPage = lazy(() => import('./pages/AuditPage'))
const UsersPage = lazy(() => import('./pages/UsersPage'))

// 列印頁與管理頁另外切成小檔，櫃台平常用不到就不先下載
export default function App() {
  const { me, loading } = useAuth()
  if (loading) return <div className="p-6 text-sm text-muted-foreground">載入中…</div>
  if (!me) return <LoginPage />
  return (
    <ConfigProvider>
      <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">載入中…</div>}>
      <Routes>
        <Route path="/print/name-list" element={<NameListPrint />} />
        <Route path="/print/cards" element={<CardsPrint />} />
        <Route path="/print/application-form" element={<ApplicationFormPrint />} />
        <Route path="/print/labels" element={<LabelsPrint />} />
        <Route path="/print/wenshu" element={<WenshuPrint />} />
        <Route element={<Layout />}>
          <Route path="/" element={<SearchPage />} />
          <Route path="/registry" element={<RegistryPage />} />
          <Route path="/households/new" element={<HouseholdFormPage />} />
          <Route path="/households/:id" element={<HouseholdPage />} />
          <Route path="/households/:id/edit" element={<HouseholdFormPage />} />
          <Route path="/members/:id" element={<MemberPage />} />
          <Route path="/orders/:id" element={<OrderPage />} />
          <Route path="/closing" element={<ClosingPage />} />
          <Route path="/print" element={<PrintPage />} />
          <Route path="/mailing" element={<MailingPage />} />
          <Route path="/light-types" element={<LightTypesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/users" element={me.role === 'ADMIN' ? <UsersPage /> : <Navigate to="/" replace />} />
          <Route path="/audit" element={me.role === 'ADMIN' ? <AuditPage /> : <Navigate to="/" replace />} />
          <Route path="/import" element={me.role === 'ADMIN' ? <ImportPage /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      </Suspense>
    </ConfigProvider>
  )
}
