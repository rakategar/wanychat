import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import CookieConsent from './components/CookieConsent'
import { ToastProvider } from './components/ui'
import { registerSW } from './pwa'
import './styles.css'

registerSW()
// Loader awal (index.html, khusus rute panel) diganti loader React begitu aplikasi jalan
document.getElementById('boot-loader')?.remove()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <App />
      <CookieConsent />
    </ToastProvider>
  </StrictMode>,
)
