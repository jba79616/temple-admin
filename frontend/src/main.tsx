import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import App from './App'
import AppError from './components/AppError'
import { ConfirmProvider } from './components/confirm'
import { Toaster } from './components/ui/sonner'
import { TooltipProvider } from './components/ui/tooltip'
import { AuthProvider } from './lib/auth'
import './index.css'

const router = createBrowserRouter([{ path: '*', element: <App />, errorElement: <AppError /> }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <TooltipProvider delayDuration={300}>
        <ConfirmProvider>
          <RouterProvider router={router} />
          <Toaster theme="light" position="top-center" richColors closeButton />
        </ConfirmProvider>
      </TooltipProvider>
    </AuthProvider>
  </StrictMode>,
)
