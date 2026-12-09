import { useEffect, useMemo, useState } from 'react'
import { AccountPage } from './component/AccountPage'
import { AdminDashboardPage } from './component/AdminDashboardPage'
import { AboutPage, BlogPage, PodcastPage, WhatWeOfferPage } from './component/InformationPages'
import { ManagementPage } from './component/ManagementPage'
import { RagChatBubble } from './component/RagChatBubble'
import { ServicePage } from './component/ServicePage'
import { SiteHeader, type PageKey } from './component/SiteHeader'
import { useUserInfo, useUserInfoActions } from './component/userInfo/UserInfoHooks'
import { AppPresenter } from './presenter/AppPresenter'
import './App.css'

function pageFromHash(): PageKey {
  const value = window.location.hash.replace('#', '').split('/')[0]
  return ['services', 'account', 'blog', 'podcasts', 'offerings', 'about', 'manage', 'admin'].includes(value)
    ? value as PageKey
    : 'services'
}

function App() {
  const [page, setPage] = useState<PageKey>(pageFromHash)
  const [appError, setAppError] = useState('')
  const userInfo = useUserInfo()
  const { updateUserInfo, setSupabaseConnection } = useUserInfoActions()
  const canManage = userInfo.isCoach || userInfo.isAdmin

  const presenter = useMemo(() => new AppPresenter({
    updateUserInfo,
    setSupabaseConnection,
    showError: setAppError,
  }), [setSupabaseConnection, updateUserInfo])

  useEffect(() => {
    const syncPage = () => setPage(pageFromHash())
    window.addEventListener('hashchange', syncPage)
    return () => window.removeEventListener('hashchange', syncPage)
  }, [])

  useEffect(() => presenter.initialize(), [presenter])

  return (
    <div className="site-shell">
      <SiteHeader activePage={page} canManage={canManage} isAdmin={userInfo.isAdmin} />
      <main>
        {appError && <p className="error-banner" role="alert">{appError}</p>}
        {page === 'services' && <ServicePage />}
        {page === 'account' && <AccountPage />}
        {page === 'blog' && <BlogPage />}
        {page === 'podcasts' && <PodcastPage />}
        {page === 'offerings' && <WhatWeOfferPage />}
        {page === 'about' && <AboutPage />}
        {page === 'manage' && <ManagementPage />}
        {page === 'admin' && <AdminDashboardPage />}
      </main>
      <RagChatBubble />
      <footer className="site-footer">
        <a className="brand-logo-link footer-brand-logo" href="#services" aria-label="Living Dawn home">
          <img className="brand-logo" src="/Living%20Dawn%20Logo.png" alt="Living Dawn" />
        </a>
        <p>Wellness is personal, not universal. Small, steady steps can make room for new possibilities.</p>
        <span>© {new Date().getFullYear()} Living Dawn</span>
      </footer>
    </div>
  )
}

export default App
