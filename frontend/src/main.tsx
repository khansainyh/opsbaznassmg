import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './context/AuthContext'
import { FiscalYearProvider } from './context/FiscalYearContext'
import ErrorBoundary from './components/ErrorBoundary'
import { registerSW } from 'virtual:pwa-register'

// Setup auto update service worker
registerSW({ immediate: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <FiscalYearProvider>
          <App />
        </FiscalYearProvider>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
)
