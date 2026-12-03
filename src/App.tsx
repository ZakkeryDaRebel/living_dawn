import { useEffect, useState } from 'react'
import { AccountPage } from './component/AccountPage'
import { AboutPage, BlogPage, PodcastPage, WhatWeOfferPage } from './component/InformationPages'
import { ManagementPage } from './component/ManagementPage'
import { ServicePage } from './component/ServicePage'
import { SiteHeader, type PageKey } from './component/SiteHeader'
import { supabaseService } from './model/SupabaseService'
import './App.css'

function pageFromHash(): PageKey {
  const value = window.location.hash.replace('#', '')
  return ['services', 'account', 'blog', 'podcasts', 'offerings', 'about', 'manage'].includes(value)
    ? value as PageKey
    : 'services'
}

function App() {
  const [page, setPage] = useState<PageKey>(pageFromHash)
  const [canManage, setCanManage] = useState(false)

  useEffect(() => {
    const syncPage = () => setPage(pageFromHash())
    window.addEventListener('hashchange', syncPage)
    return () => window.removeEventListener('hashchange', syncPage)
  }, [])

  useEffect(() => {
    const refreshAccess = () => {
      void supabaseService.getManagerAccess()
        .then((access) => setCanManage(access.isCoach || access.isAdmin))
        .catch(() => setCanManage(false))
    }
    const unsubscribe = supabaseService.onAuthStateChange(() => queueMicrotask(refreshAccess))
    refreshAccess()
    return unsubscribe
  }, [])

  return (
    <div className="site-shell">
      <SiteHeader activePage={page} canManage={canManage} />
      <main>
        {page === 'services' && <ServicePage />}
        {page === 'account' && <AccountPage />}
        {page === 'blog' && <BlogPage />}
        {page === 'podcasts' && <PodcastPage />}
        {page === 'offerings' && <WhatWeOfferPage />}
        {page === 'about' && <AboutPage />}
        {page === 'manage' && <ManagementPage />}
      </main>
      <footer className="site-footer">
        <a className="wordmark" href="#services">living dawn<span>.</span></a>
        <p>Small, steady steps toward feeling more like yourself.</p>
        <span>© {new Date().getFullYear()} Living Dawn</span>
      </footer>
    </div>
  )
}

export default App
