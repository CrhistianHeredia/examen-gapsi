import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import { AuthProvider } from './auth/AuthProvider.jsx'
import { ServicesProvider } from './services/ServicesProvider.jsx'
import App from './App.jsx'

const queryClient = new QueryClient()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ServicesProvider>
          <App />
        </ServicesProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
