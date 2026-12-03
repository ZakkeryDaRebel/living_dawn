import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { UserInfoProvider } from './component/userInfo/UserInfoProvider'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UserInfoProvider>
      <App />
    </UserInfoProvider>
  </StrictMode>,
)
