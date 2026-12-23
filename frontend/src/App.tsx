import { Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import { useAuth } from './lib/auth'
import { ConfigProvider } from './lib/config'
import { lazyPage } from './lib/lazyPage'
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

const CardsPrint = lazyPage(() => import('./pages/print/CardsPrint'))
const NameListPrint = lazyPage(() => import('./pages/print/NameListPrint'))
const ApplicationFormPrint = lazyPage(() => import('./pages/print/ApplicationFormPrint'))
const LabelsPrint = lazyPage(() => import('./pages/print/LabelsPrint'))
const WenshuPrint = lazyPage(() => import('./pages/print/WenshuPrint'))
const BaguaCardsPrint = lazyPage(() => import('./pages/print/BaguaCardsPrint'))
const ChantListPrint = lazyPage(() => import('./pages/print/ChantListPrint'))
const ImportPage = lazyPage(() => import('./pages/ImportPage'))
const ScanImportPage = lazyPage(() => import('./pages/scan/ScanImportPage'))
const ScanBatchPage = lazyPage(() => import('./pages/scan/ScanBatchPage'))
const ScanConfirmPage = lazyPage(() => import('./pages/scan/ScanConfirmPage'))
const AuditPage = lazyPage(() => import('./pages/AuditPage'))
const UsersPage = lazyPage(() => import('./pages/UsersPage'))
const ChantPage = lazyPage(() => import('./pages/ChantPage'))
const DuplicatesPage = lazyPage(() => import('./pages/DuplicatesPage'))
const ReprintPage = lazyPage(() => import('./pages/ReprintPage'))

// 列印頁與管理頁另外切成小檔，櫃台平常用不到就不先下載；部署新版後舊分頁載不到舊檔會自動重新整理（lazyPage）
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
        <Route path="/print/bagua-cards" element={<BaguaCardsPrint />} />
        <Route path="/print/chant-list" element={<ChantListPrint />} />
        <Route element={<Layout />}>
          <Route path="/" element={<SearchPage />} />
          <Route path="/registry" element={<RegistryPage />} />
          <Route path="/registry/duplicates" element={<DuplicatesPage />} />
          <Route path="/households/new" element={<HouseholdFormPage />} />
          <Route path="/households/:id" element={<HouseholdPage />} />
          <Route path="/households/:id/edit" element={<HouseholdFormPage />} />
          <Route path="/members/:id" element={<MemberPage />} />
          <Route path="/orders/:id" element={<OrderPage />} />
          <Route path="/closing" element={<ClosingPage />} />
          <Route path="/print" element={<PrintPage />} />
          <Route path="/print/reprint" element={<ReprintPage />} />
          <Route path="/scan" element={<ScanImportPage />} />
          <Route path="/scan/:batchId" element={<ScanBatchPage />} />
          <Route path="/scan/drafts/:draftId" element={<ScanConfirmPage />} />
          <Route path="/mailing" element={<MailingPage />} />
          <Route path="/chant" element={<ChantPage />} />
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
